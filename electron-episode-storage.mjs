import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, promises as fs, rmSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { shell } from 'electron'

const safeId = /^[a-z0-9-]{36}$/
const viewable = new Set(['.pdf', '.txt', '.md', '.csv', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp',
  '.tiff', '.heic', '.avif', '.docx', '.xlsx', '.pptx', '.odt', '.ods', '.odp', '.mp3', '.wav', '.mp4', '.webm'])

function id(value) {
  if (typeof value !== 'string' || !safeId.test(value)) throw new Error('Invalid episode or attachment ID.')
  return value
}

function fileName(value) {
  const name = String(value || '').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '_').slice(0, 150)
    .trim().replace(/[. ]+$/, '') || 'Attachment'
  return /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name) ? '_' + name : name
}

async function atomicWrite(target, contents) {
  const temporary = target + '.pending'
  try {
    await fs.writeFile(temporary, contents, { flush: true })
    await fs.rename(temporary, target)
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {})
  }
}

async function hashFile(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

async function copyVerified(source, destination) {
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = join(source, entry.name)
    const to = join(destination, entry.name)
    if (entry.isDirectory()) {
      await fs.mkdir(to)
      await copyVerified(from, to)
    } else if (entry.isFile()) {
      await fs.copyFile(from, to)
      if (await hashFile(from) !== await hashFile(to)) throw new Error('The copied data did not match the original.')
    } else {
      throw new Error('The data folder contains a link or an unsupported file.')
    }
  }
}

export function createEpisodeStorage({ app, dialog, window, getRoot, setRoot, defaultRoot, pointer }) {
  const temporaryRoot = join(app.getPath('temp'), 'daily-tracker-episode-' + randomUUID())
  app.on('will-quit', () => {
    try { rmSync(temporaryRoot, { force: true, recursive: true }) }
    catch (error) { console.warn('Could not clear temporary episode files:', error.code) }
  })

  async function resolveRoot() {
    const root = getRoot()
    if (root === defaultRoot) await fs.mkdir(root, { recursive: true })
    else if (await fs.readFile(join(root, '.daily-tracker'), 'utf8').catch(() => '') !== '1') {
      throw new Error('The selected data folder is unavailable. Reconnect it or return it to its original location.')
    }
    return root
  }

  async function chooseRoot() {
    const selection = await dialog.showOpenDialog(window(), {
      title: 'Choose a parent folder for Daily Tracker data', properties: ['openDirectory', 'createDirectory']
    })
    if (selection.canceled) return { canceled: true }
    const source = await fs.realpath(await resolveRoot())
    const parent = await fs.realpath(selection.filePaths[0])
    const relation = relative(source, parent)
    const outside = relation === '..' || relation.startsWith('..' + sep) || isAbsolute(relation)
    if (!outside) {
      throw new Error('Choose a location outside the current data folder.')
    }
    const preferred = join(parent, 'Daily Tracker Data')
    let destination = preferred
    try { await fs.mkdir(destination) }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
      destination = await fs.mkdtemp(preferred + '-')
    }
    try {
      await copyVerified(source, destination)
      await atomicWrite(join(destination, '.daily-tracker'), '1')
      await fs.mkdir(dirname(pointer), { recursive: true })
      await atomicWrite(pointer, JSON.stringify({ root: destination }))
      setRoot(destination)
      return { path: join(destination, 'episode-library'), records: destination }
    } catch (error) {
      await fs.rm(destination, { recursive: true, force: true }).catch(() => {})
      throw error
    }
  }

  async function readRecord(folder) {
    try { return JSON.parse(await fs.readFile(join(folder, 'record.json'), 'utf8')) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      return null
    }
  }

  return async (operation, args = {}) => {
    if (operation === 'choose') return chooseRoot()
    const root = await resolveRoot()
    const library = join(root, 'episode-library')
    const folder = () => join(library, id(args.episode))
    const attachment = (episode, file) => join(library, id(episode), id(file))
    const staged = () => join(temporaryRoot, id(args.file))
    switch (operation) {
      case 'info': return { path: library, records: root }
      case 'record': return { record: await readRecord(folder()) }
      case 'list': {
        const entries = await fs.readdir(library, { withFileTypes: true }).catch(error => {
          if (error.code === 'ENOENT') return []
          throw error
        })
        const folders = []
        for (const entry of entries) {
          if (!entry.isDirectory() || !safeId.test(entry.name)) continue
          const record = await readRecord(join(library, entry.name))
          if (record) folders.push(record)
        }
        return { folders }
      }
      case 'saveRecord':
        if (args.record?.id !== args.episode) throw new Error('Invalid episode record.')
        await fs.mkdir(folder(), { recursive: true })
        await atomicWrite(join(folder(), 'record.json'), JSON.stringify(args.record))
        break
      case 'append': {
        await fs.mkdir(temporaryRoot, { recursive: true })
        const bytes = Buffer.from(args.data, 'base64')
        if (bytes.length > 768 * 1024) throw new Error('Invalid attachment chunk.')
        if (args.offset === 0) await fs.writeFile(staged(), bytes)
        else {
          if ((await fs.stat(staged())).size !== args.offset) throw new Error('Attachment upload was interrupted.')
          await fs.appendFile(staged(), bytes)
        }
        break
      }
      case 'commit': {
        const target = attachment(args.episode, args.file)
        await fs.mkdir(folder(), { recursive: true })
        const pending = target + '.pending'
        try {
          if (args.size === 0) await fs.writeFile(pending, '')
          else {
            if ((await fs.stat(staged())).size !== args.size) throw new Error('Attachment upload was interrupted.')
            await fs.copyFile(staged(), pending)
          }
          await fs.rename(pending, target)
        } finally {
          await fs.rm(pending, { force: true }).catch(() => {})
        }
        break
      }
      case 'discard': await fs.rm(staged(), { force: true }); break
      case 'removeFile': await fs.rm(attachment(args.episode, args.file), { force: true }); break
      case 'removeFolder': await fs.rm(folder(), { recursive: true, force: true }); break
      case 'open': {
        const name = fileName(args.name)
        if (!viewable.has(extname(name).toLowerCase())) {
          throw new Error('Use Save a copy to open this file type with an app of your choice.')
        }
        await fs.mkdir(temporaryRoot, { recursive: true })
        const view = await fs.mkdtemp(join(temporaryRoot, 'view-'))
        const target = join(view, name)
        await fs.copyFile(attachment(args.episode, args.file), target)
        const error = await shell.openPath(target)
        if (error) throw new Error(error)
        break
      }
      case 'saveCopy': {
        const selected = await dialog.showSaveDialog(window(), { defaultPath: fileName(args.name) })
        if (selected.canceled) return { saved: false }
        await fs.copyFile(attachment(args.episode, args.file), selected.filePath)
        return { saved: true }
      }
      case 'writeBackup': {
        const selected = await dialog.showSaveDialog(window(), {
          defaultPath: basename(args.name), filters: [{ name: 'Episode Library backup', extensions: ['dtlib'] }]
        })
        if (selected.canceled) return { saved: false }
        const temporary = selected.filePath + '.' + randomUUID() + '.pending'
        const entries = args.entries
        try {
          await pipeline((async function* () {
            yield Buffer.from(args.header, 'base64')
            for (const entry of entries) {
              const path = attachment(entry.episode, entry.file)
              if ((await fs.stat(path)).size !== entry.size) throw new Error('An attachment has changed.')
              yield* createReadStream(path)
            }
          })(), createWriteStream(temporary, { flags: 'wx' }))
          await fs.rename(temporary, selected.filePath)
        } finally {
          await fs.rm(temporary, { force: true }).catch(() => {})
        }
        return { saved: true }
      }
      default: throw new Error('Unknown storage action.')
    }
    return {}
  }
}
