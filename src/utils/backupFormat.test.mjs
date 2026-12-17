import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBackup, readBackup } from './backupFormat.mjs'

test('restores a previous dashboard backup and keeps device alarms separate', () => {
  const data = { quotes: ['Keep going'], '2026-12-16': { notes: 'A note', habits: { Walk: true } } }
  assert.deepEqual(readBackup(JSON.stringify(data)), { data, clocks: null })
})

test('accepts a versioned backup with alarm schedules and audio', () => {
  const clocks = {
    alarms: [{ id: 'starter-1', time: '06:30', label: 'Wake up', enabled: true, days: [1], sound: 'pulse', at: 1800000000000 }],
    sounds: [{ id: 'd8cd127c-7cb2-4cc2-9fcb-51a636044a49', type: 'audio/wav', base64: 'YQ==' }]
  }
  const data = { quotes: [], pfls: { schemaVersion: 1, openingAmounts: {}, transactions: [] } }
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(data, clocks))), { data, clocks })
})

test('keeps the persistent list in a backup and rejects duplicate item IDs', () => {
  const data = { rememberItems: [{ id: 'errand', text: 'Buy groceries\nPick up a parcel' }] }
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(data, null))), { data, clocks: null })
  const duplicate = { rememberItems: [...data.rememberItems, { id: 'errand', text: 'Other item' }] }
  assert.throws(() => readBackup(JSON.stringify(makeBackup(duplicate, null))), /rememberItems/)
})

test('rejects unrelated files, invalid values, bad dates, and unsupported versions', () => {
  for (const text of [
    '{}', '{"name":"Unrelated file"}', '{"quotes":["ok",{}]}', '{"2026-02-31":{"notes":"wrong"}}',
    '{"pfls":{"schemaVersion":1,"openingAmounts":{},"transactions":[{"amountPaise":-3}]}}',
    '{"format":"daily-life-tracker","version":2,"data":{}}',
    '{"quotes":[],"__proto__":{"bad":true}}'
  ]) assert.throws(() => readBackup(text))
  const badClock = { alarms: [{ id: 'starter-1', time: '25:00' }], sounds: [] }
  assert.throws(() => readBackup(JSON.stringify(makeBackup({}, badClock))), /alarm/)
})
