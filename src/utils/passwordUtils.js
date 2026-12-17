const iterations = 600_000
const encoder = new TextEncoder()
const decoder = new TextDecoder()

const random = length => crypto.getRandomValues(new Uint8Array(length))
const decode = value => Uint8Array.from(atob(value), character => character.charCodeAt(0))

function encode(bytes) {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

async function derive(secret, salt, purpose) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveBits'])
  const context = encoder.encode(purpose + ':')
  const input = new Uint8Array(context.length + salt.length)
  input.set(context)
  input.set(salt, context.length)
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: input, iterations }, base, 256
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password) {
  const salt = random(16)
  return `pbkdf2:${encode(salt)}:${encode(await derive(password, salt, 'password-verifier'))}`
}

export async function verifyPassword(password, hash) {
  if (/^[a-f0-9]{64}$/.test(hash)) {
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(password))
    return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('') === hash
  }
  const [format, salt, expected] = String(hash).split(':')
  if (format !== 'pbkdf2' || !/^[a-z0-9+/]{22}==$/i.test(salt) || !/^[a-z0-9+/]{43}=$/i.test(expected)) return false
  return encode(await derive(password, decode(salt), 'password-verifier')) === expected
}

export const newDataKey = () => encode(random(32))

export function newRecoveryCode() {
  const hex = Array.from(random(16), value => value.toString(16).padStart(2, '0')).join('').toUpperCase()
  return hex.match(/.{4}/g).join('-')
}

async function cipherKey(key) {
  return crypto.subtle.importKey('raw', decode(key), 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function sealRecord(key, purpose, value) {
  const iv = random(12)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(purpose) },
    await cipherKey(key), encoder.encode(JSON.stringify(value))
  )
  return { iv: encode(iv), data: encode(new Uint8Array(ciphertext)) }
}

export async function openRecord(key, purpose, record) {
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(record.iv), additionalData: encoder.encode(purpose) },
    await cipherKey(key), decode(record.data)
  )
  return JSON.parse(decoder.decode(decrypted))
}

export async function wrapDataKey(secret, purpose, key) {
  const salt = random(16)
  const derived = await derive(secret, salt, purpose)
  return { salt: encode(salt), ...await sealRecord(encode(derived), purpose, key) }
}

export async function unwrapDataKey(secret, purpose, wrapper) {
  if (!wrapper || !/^[a-z0-9+/]{22}==$/i.test(wrapper.salt)) return null
  const derived = await derive(secret, decode(wrapper.salt), purpose)
  try { return await openRecord(encode(derived), purpose, wrapper) }
  catch { return null }
}
