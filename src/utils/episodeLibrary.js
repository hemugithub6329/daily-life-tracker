import { Capacitor, registerPlugin } from '@capacitor/core'
import { backupHeader, cleanFileName, inspectLibraryBackup } from './episodeLibraryFormat.mjs'

const android = Capacitor.getPlatform() === 'android' ? registerPlugin('EpisodeStorage') : null
const desktop = window.electronAPI?.episodeStorage
export const hasNativeLibrary = Boolean(android || desktop)
const chunkSize = 768 * 1024
let queue = Promise.resolve()
let database

function serialize(action) {
  const result = queue.then(action)
  queue = result.catch(() => {})
  return result
}

function bytesToBase64(bytes) {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 16384) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 16384))
  }
  return btoa(binary)
}

function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('daily-tracker-episode-library', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('records', { keyPath: 'id' })
      request.result.createObjectStore('files')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return database
}

async function browserStorage(store, mode, action) {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode)
    const request = action(transaction.objectStore(store))
    transaction.oncomplete = () => resolve(request?.result)
    transaction.onabort = () => reject(transaction.error || new Error('Browser storage was interrupted.'))
  })
}

function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

async function browserCommand(operation, { episode, file, name, record, entries, header } = {}) {
  const key = `${episode}/${file}`
  const readFile = () => browserStorage('files', 'readonly', store => store.get(key))
  switch (operation) {
    case 'info': return { path: 'This browser on this device', records: 'This browser on this device' }
    case 'record': return { record: await browserStorage('records', 'readonly', store => store.get(episode)) }
    case 'list': return { folders: await browserStorage('records', 'readonly', store => store.getAll()) }
    case 'saveRecord': return browserStorage('records', 'readwrite', store => store.put(record))
    case 'removeFile': return browserStorage('files', 'readwrite', store => store.delete(key))
    case 'removeFolder': {
      const db = await openDatabase()
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(['records', 'files'], 'readwrite')
        transaction.objectStore('records').delete(episode)
        transaction.objectStore('files').delete(IDBKeyRange.bound(episode + '/', episode + '/\uffff'))
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(transaction.error)
      })
    }
    case 'open':
    case 'saveCopy': {
      const blob = await readFile()
      if (!blob) throw new Error('The attachment could not be found.')
      download(blob, name)
      return { saved: true }
    }
    case 'writeBackup': {
      const parts = [header]
      for (const entry of entries) {
        const blob = await browserStorage('files', 'readonly', store => store.get(`${entry.episode}/${entry.file}`))
        if (!blob || blob.size !== entry.size) throw new Error('An attachment is missing or has changed.')
        parts.push(blob)
      }
      download(new Blob(parts, { type: 'application/octet-stream' }), name)
      return { saved: true }
    }
    default: throw new Error('This storage action requires Daily Tracker for Windows or Android.')
  }
}

function command(operation, args = {}) {
  if (desktop) return desktop(operation, args)
  if (android) return android.execute({ operation, ...args })
  return browserCommand(operation, args)
}

async function upload(episode, file, blob) {
  if (!hasNativeLibrary) {
    await browserStorage('files', 'readwrite', store => store.put(blob, `${episode}/${file}`))
    return
  }
  try {
    for (let offset = 0; offset < blob.size; offset += chunkSize) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer())
      await command('append', { file, offset, data: bytesToBase64(bytes) })
    }
    await command('commit', { episode, file, size: blob.size })
  } finally {
    await command('discard', { file }).catch(() => {})
  }
}

function blank({ id, title, context }) {
  return { id, title: title.slice(0, 1000), context: context.slice(0, 2000), note: '', archived: false, files: [] }
}

async function read(target) {
  const { record } = await command('record', { episode: target.id })
  return { ...blank(target), ...record }
}

function save(record) {
  return command('saveRecord', { episode: record.id, record })
}

async function storeAttachment(record, attachment, blob) {
  await upload(record.id, attachment.id, blob)
  const next = { ...record, files: [...record.files, attachment] }
  try {
    await save(next)
  } catch (error) {
    await command('removeFile', { episode: record.id, file: attachment.id }).catch(() => {})
    throw error
  }
  return next
}

export const episodeLibrary = {
  read: target => serialize(() => read(target)),
  folders: () => serialize(async () => (await command('list')).folders),
  info: () => serialize(() => command('info')),
  chooseLocation: () => serialize(() => command('choose')),
  saveNote: (target, note) => serialize(async () => {
    const record = { ...await read(target), title: target.title.slice(0, 1000), context: target.context.slice(0, 2000),
      archived: target.archived, note }
    await save(record)
    return record
  }),
  addFiles: (target, files) => serialize(async () => {
    let record = { ...await read(target), title: target.title.slice(0, 1000), context: target.context.slice(0, 2000),
      archived: target.archived }
    for (const file of files) {
      record = await storeAttachment(record, {
        id: crypto.randomUUID(), name: cleanFileName(file.name) || 'Attachment',
        type: file.type.slice(0, 160), size: file.size
      }, file)
    }
    return record
  }),
  rename: (target, id, name) => serialize(async () => {
    const safeName = cleanFileName(name)
    if (!safeName) throw new Error('Enter a file name.')
    const record = await read(target)
    const next = { ...record, files: record.files.map(file => file.id === id ? { ...file, name: safeName } : file) }
    await save(next)
    return next
  }),
  removeFile: (target, id) => serialize(async () => {
    const record = await read(target)
    const next = { ...record, files: record.files.filter(file => file.id !== id) }
    await save(next)
    try { await command('removeFile', { episode: target.id, file: id }) }
    catch (error) {
      await save(record)
      throw error
    }
    return next
  }),
  open: (episode, file) => serialize(() => command('open', { episode, file: file.id, name: file.name, type: file.type })),
  saveCopy: (episode, file) => serialize(() => command('saveCopy', { episode, file: file.id, name: file.name, type: file.type })),
  retire: (ids, remove) => serialize(async () => {
    const { folders } = await command('list')
    const selected = new Set(ids)
    for (const folder of folders) {
      if (!selected.has(folder.id)) continue
      if (remove) await command('removeFolder', { episode: folder.id })
      else await save({ ...folder, archived: true })
    }
  }),
  export: () => serialize(async () => {
    const { folders } = await command('list')
    if (!folders.length) throw new Error('Save a note or attachment before exporting the library.')
    const header = backupHeader(folders)
    const entries = folders.flatMap(folder =>
      folder.files.map(file => ({ episode: folder.id, file: file.id, size: file.size })))
    const name = `daily-tracker-episode-library-${new Date().toISOString().slice(0, 10)}.dtlib`
    return command('writeBackup', { name, header: hasNativeLibrary ? bytesToBase64(header) : header, entries })
  }),
  import: file => serialize(async () => {
    const { folders, start } = await inspectLibraryBackup(file)
    let offset = start
    for (const folder of folders) {
      let record = await read(folder)
      record = {
        ...record,
        archived: record.files.length || record.note ? record.archived : folder.archived,
        note: record.note || folder.note
      }
      await save(record)
      const existing = new Set(record.files.map(entry => entry.id))
      for (const entry of folder.files) {
        if (!existing.has(entry.id)) record = await storeAttachment(record, entry,
          file.slice(offset, offset + entry.size, entry.type))
        offset += entry.size
      }
    }
  })
}

export function formatLibrarySize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}
