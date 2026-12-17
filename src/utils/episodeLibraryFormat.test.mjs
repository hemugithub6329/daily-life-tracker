import assert from 'node:assert/strict'
import test from 'node:test'
import { backupHeader, cleanFileName, episodeLibraryId, inspectLibraryBackup } from './episodeLibraryFormat.mjs'

test('episode storage keeps the original identity after tracker renumbering and renaming', async () => {
  const original = { id: 12, name: 'Episode 12' }
  const identity = await episodeLibraryId('gs', 'modern-history', original)
  assert.equal(await episodeLibraryId('gs', 'modern-history', { id: 12, name: 'New title' }), identity)
  assert.equal(await episodeLibraryId('gs', 'modern-history', { id: 11, libraryId: identity }), identity)
  assert.notEqual(await episodeLibraryId('psir', 'modern-history', original), identity)
  assert.notEqual(await episodeLibraryId('gs', 'polity', original), identity)
  assert.notEqual(await episodeLibraryId('gs', 'modern-history', { ...original, libraryId: crypto.randomUUID() }), identity)
})

test('library archives preserve binary attachments, empty files, and UTF-8 notes', async () => {
  const attachment = { id: crypto.randomUUID(), name: 'Revision.pdf', type: 'application/pdf', size: 4 }
  const folders = [{
    id: crypto.randomUUID(), title: 'Episode 2', context: 'GS / History', archived: true, note: 'Notes — इतिहास',
    files: [attachment, { id: crypto.randomUUID(), name: 'Empty.txt', type: 'text/plain', size: 0 }]
  }]
  const header = backupHeader(folders)
  const file = new Blob([header, Uint8Array.of(0, 4, 255, 18)])
  const result = await inspectLibraryBackup(file)
  assert.deepEqual(result.folders, folders)
  assert.equal(result.start, header.length)
  assert.deepEqual(new Uint8Array(await file.slice(result.start).arrayBuffer()), Uint8Array.of(0, 4, 255, 18))
  await assert.rejects(inspectLibraryBackup(file.slice(0, file.size - 1)), /invalid attachment/)
  await assert.rejects(inspectLibraryBackup(new Blob([file, 'extra'])), /unexpected data/)
})

test('library archives reject duplicate IDs, traversal paths, and ordinary backup files', async () => {
  const folder = { id: crypto.randomUUID(), title: 'Episode 2', context: '', archived: false, note: '', files: [] }
  const unsafe = { id: crypto.randomUUID(), name: '../document.pdf', type: '', size: 0 }
  await assert.rejects(inspectLibraryBackup(new Blob([backupHeader([folder, folder])])), /invalid episode folder/)
  await assert.rejects(inspectLibraryBackup(new Blob([backupHeader([{ ...folder, files: [unsafe] }])])), /invalid attachment/)
  await assert.rejects(inspectLibraryBackup(new Blob(['{"version":1,"data":{}}'])), /Episode Library backup/)
  const trimmed = cleanFileName('n'.repeat(149) + '.more')
  assert.equal(trimmed, 'n'.repeat(149))
})
