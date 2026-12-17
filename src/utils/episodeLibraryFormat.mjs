const encoder = new TextEncoder()
const magic = encoder.encode('DTLIB001')
const maxManifestBytes = 32 * 1024 * 1024

export const isEpisodeId = value => typeof value === 'string' && /^[a-z0-9-]{36}$/.test(value)
export const cleanFileName = value => String(value || '').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '_')
  .trim().slice(0, 150).replace(/[. ]+$/, '')

export async function episodeLibraryId(section, category, item) {
  if (isEpisodeId(item.libraryId)) return item.libraryId
  const identity = JSON.stringify([section, category, String(item.id)])
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(identity)))
  return 'old-' + Array.from(hash.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function backupHeader(folders) {
  const manifest = encoder.encode(JSON.stringify(folders))
  if (manifest.length > maxManifestBytes) throw new Error('The notes and file list are too large for one backup.')
  const header = new Uint8Array(12 + manifest.length)
  header.set(magic)
  new DataView(header.buffer).setUint32(8, manifest.length)
  header.set(manifest, 12)
  return header
}

export async function inspectLibraryBackup(file) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (header.length !== 12 || magic.some((byte, index) => header[index] !== byte)) {
    throw new Error('Choose an Episode Library backup (.dtlib).')
  }
  const length = new DataView(header.buffer).getUint32(8)
  if (!length || length > maxManifestBytes || 12 + length > file.size) throw new Error('The library backup is incomplete.')
  let folders
  try { folders = JSON.parse(await file.slice(12, 12 + length).text()) }
  catch { throw new Error('The library backup could not be read.') }
  if (!Array.isArray(folders)) throw new Error('The library backup is invalid.')
  const folderIds = new Set()
  let offset = 12 + length
  for (const folder of folders) {
    if (!folder || !isEpisodeId(folder.id) || folderIds.has(folder.id) ||
      typeof folder.title !== 'string' || folder.title.length > 1000 ||
      typeof folder.context !== 'string' || folder.context.length > 2000 ||
      typeof folder.note !== 'string' || folder.note.length > 200000 ||
      typeof folder.archived !== 'boolean' || !Array.isArray(folder.files)) {
      throw new Error('The backup contains an invalid episode folder.')
    }
    folderIds.add(folder.id)
    const fileIds = new Set()
    for (const attachment of folder.files) {
      if (!attachment || !isEpisodeId(attachment.id) || fileIds.has(attachment.id) ||
        typeof attachment.name !== 'string' || !attachment.name || cleanFileName(attachment.name) !== attachment.name ||
        typeof attachment.type !== 'string' || attachment.type.length > 160 ||
        !Number.isSafeInteger(attachment.size) || attachment.size < 0 || attachment.size > file.size - offset) {
        throw new Error('The backup contains an invalid attachment.')
      }
      fileIds.add(attachment.id)
      offset += attachment.size
    }
  }
  if (offset !== file.size) throw new Error('The backup contains unexpected data.')
  return { folders, start: 12 + length }
}
