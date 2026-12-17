import test from 'node:test'
import assert from 'node:assert/strict'
import storage from './fileStorage.js'

let persisted
globalThis.window = { electronAPI: {
  readFile: async () => structuredClone(persisted),
  writeFile: async data => { persisted = structuredClone(data); return true }
} }

test('list edits survive simultaneous saves in other features', async () => {
  persisted = { quotes: ['First quote'] }
  assert.deepEqual(await storage.getRememberItems(), [])
  const first = { id: 'a', text: 'Buy groceries' }
  const second = { id: 'b', text: 'Call the clinic' }
  await Promise.all([
    storage.updateRememberItems(items => [...items, first]),
    storage.saveQuotes(['New quote']),
    storage.updateRememberItems(items => [...items, second])
  ])
  assert.deepEqual(await storage.getRememberItems(), [first, second])
  assert.deepEqual(persisted.quotes, ['New quote'])
})

test('the persistent list supports editing, deleting, and a full backup restore', async () => {
  persisted = {}
  await storage.updateRememberItems(() => [{ id: 'a', text: 'Buy groceries' }])
  await storage.updateRememberItems(items => items.map(item => ({ ...item, text: 'Buy groceries and rice' })))
  const backup = await storage.getAll()
  await storage.updateRememberItems(items => items.filter(item => item.id !== 'a'))
  assert.deepEqual(await storage.getRememberItems(), [])
  await storage.replaceAll(backup)
  assert.deepEqual(await storage.getRememberItems(), [{ id: 'a', text: 'Buy groceries and rice' }])
})
