import storage from '../../utils/fileStorage.js'
import { newDataKey, newRecoveryCode, openRecord, sealRecord, unwrapDataKey, verifyPassword, wrapDataKey } from '../../utils/passwordUtils.js'

const passwordPurpose = 'notes password'
const recoveryPurpose = 'notes recovery'
const notePurpose = date => 'note ' + date

function fieldsFor(data, date) {
  const value = data[date]
  return typeof value === 'string' ? { notes: value } : { ...value }
}

export function readNoteRecord(data, date) {
  const fields = fieldsFor(data, date)
  return {
    locked: Boolean(fields.protectedNote || (fields.isLocked && data.masterPasswordHash)),
    text: fields.notes ?? fields.note ?? '',
    encrypted: fields.protectedNote
  }
}

function dateEntries(data) {
  return Object.keys(data).filter(key => /^\d{4}-\d{2}-\d{2}$/.test(key))
}

function clearLegacy(data) {
  delete data.masterPasswordHash
  delete data.masterPasswordRecoveryPatternHash
  return data
}

async function changeNotes(change) {
  let result
  if (await storage.updateData(async data => { result = await change(data) }) !== true) {
    throw new Error('The device could not save note protection.')
  }
  return result
}

async function initializeVault(data, password, hint) {
  const key = newDataKey()
  const recoveryCode = newRecoveryCode()
  const [passwordWrapper, recoveryWrapper] = await Promise.all([
    wrapDataKey(password, passwordPurpose, key),
    wrapDataKey(recoveryCode, recoveryPurpose, key)
  ])
  for (const date of dateEntries(data)) {
    const note = readNoteRecord(data, date)
    if (note.locked && note.text) await assignNote(data, date, note.text, key)
  }
  clearLegacy(data)
  data.masterPasswordHint = hint
  data.notesVault = { password: passwordWrapper, recovery: recoveryWrapper }
  return { key, recoveryCode }
}

async function assignNote(data, date, text, key) {
  const fields = fieldsFor(data, date)
  delete fields.note
  delete fields.notes
  delete fields.protectedNote
  delete fields.isLocked
  if (key && text.trim()) {
    fields.protectedNote = await sealRecord(key, notePurpose(date), text)
    fields.isLocked = true
  } else {
    fields.notes = text
  }
  data[date] = fields
}

export function readNoteSecurity(data) {
  return {
    configured: Boolean(data.notesVault || data.masterPasswordHash),
    hint: data.masterPasswordHint || '',
    recoveryCode: Boolean(data.notesVault?.recovery),
    legacyPattern: Boolean(!data.notesVault && data.masterPasswordRecoveryPatternHash)
  }
}

export async function unlockNotes(password) {
  const data = await storage.getAll()
  if (data.notesVault) {
    const key = await unwrapDataKey(password, passwordPurpose, data.notesVault.password)
    if (key) return { key }
  } else {
    return changeNotes(async current => {
      if (current.notesVault || !await verifyPassword(password, current.masterPasswordHash)) {
        throw new Error('Incorrect notes password.')
      }
      return initializeVault(current, password, current.masterPasswordHint || '')
    })
  }
  throw new Error('Incorrect notes password.')
}

export async function openNote(date, key) {
  const note = readNoteRecord(await storage.getAll(), date)
  if (!note.encrypted) return note.text
  return openRecord(key, notePurpose(date), note.encrypted)
}

export async function writeNote(date, text, key = null) {
  await changeNotes(async data => {
    if (key && !data.notesVault) throw new Error('Set a notes password before protecting this note.')
    await assignNote(data, date, text, key)
  })
}

export async function createNoteProtection(date, text, password, hint) {
  return changeNotes(async data => {
    if (readNoteSecurity(data).configured) throw new Error('Open the note again and enter the current notes password.')
    const result = await initializeVault(data, password, hint)
    await assignNote(data, date, text, result.key)
    return result
  })
}

export const changeNotesPassword = ({ current, password, hint, recovery = false }) => changeNotes(async data => {
  if (!data.notesVault) {
    const hash = recovery ? data.masterPasswordRecoveryPatternHash : data.masterPasswordHash
    if (!await verifyPassword(current, hash)) throw new Error('The current password or recovery pattern is incorrect.')
    return initializeVault(data, password, hint)
  }
  const purpose = recovery ? recoveryPurpose : passwordPurpose
  const secret = recovery ? current.trim().toUpperCase().replace(/[\s-]/g, '').match(/.{1,4}/g)?.join('-') : current
  const key = secret && await unwrapDataKey(secret, purpose, data.notesVault[recovery ? 'recovery' : 'password'])
  if (!key) throw new Error('The current password or recovery code is incorrect.')
  data.notesVault.password = await wrapDataKey(password, passwordPurpose, key)
  data.masterPasswordHint = hint
  return { key }
})

export const removeNotesPassword = password => changeNotes(async data => {
  if (data.notesVault) {
    const key = await unwrapDataKey(password, passwordPurpose, data.notesVault.password)
    if (!key) throw new Error('Incorrect notes password.')
    for (const date of dateEntries(data)) {
      const { encrypted } = readNoteRecord(data, date)
      if (encrypted) await assignNote(data, date, await openRecord(key, notePurpose(date), encrypted), null)
    }
  } else {
    if (!await verifyPassword(password, data.masterPasswordHash)) throw new Error('Incorrect notes password.')
    for (const date of dateEntries(data)) {
      const note = readNoteRecord(data, date)
      if (note.locked) await assignNote(data, date, note.text, null)
    }
  }
  clearLegacy(data)
  delete data.notesVault
  delete data.masterPasswordHint
})
