import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { hashPassword, verifyPassword } from './passwordUtils.js'
import { changeNotesPassword, createNoteProtection, openNote, removeNotesPassword, unlockNotes, writeNote } from '../features/notes/notesVault.js'
import { createEmptyPFLSData, loadPFLSData, lockPFLS, protectPFLS, savePFLSData, unprotectPFLS, unlockPFLS } from '../features/pfls/storage.js'
import { changeMoneyNote } from '../features/pfls/moneyNotes.js'
import { calculateRunningBalances } from '../features/pfls/ledger.js'
import { nextAlarm } from '../features/alarms/schedule.js'
import { makeBackup, readBackup } from './backupFormat.mjs'

const sha = text => createHash('sha256').update(text).digest('hex')
const date = '2026-12-16'
let store = {}
globalThis.window = { electronAPI: {
  readFile: async () => structuredClone(store),
  writeFile: async data => { store = structuredClone(data); return true }
} }

test('password verifiers are salted and still accept existing SHA-256 credentials', async () => {
  const [first, second] = await Promise.all([hashPassword('same password'), hashPassword('same password')])
  assert.notEqual(first, second)
  assert.equal(await verifyPassword('same password', first), true)
  assert.equal(await verifyPassword('other password', first), false)
  assert.equal(await verifyPassword('legacy', sha('legacy')), true)
})

test('protects a note, restores through a recovery code and keeps content on password removal', async () => {
  store = { quotes: ['Other record'] }
  const { key, recoveryCode } = await createNoteProtection(date, 'Sensitive notes', 'long password', '')
  assert.equal(store[date].notes, undefined)
  assert.equal(JSON.stringify(store).includes('Sensitive notes'), false)
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(store, null))).data, store)
  await assert.rejects(unlockNotes('wrong password'), /Incorrect/)
  assert.equal(await openNote(date, key), 'Sensitive notes')
  const recovered = await changeNotesPassword({ current: recoveryCode.toLowerCase(), password: 'new password', hint: '', recovery: true })
  assert.equal(await openNote(date, recovered.key), 'Sensitive notes')
  await writeNote(date, 'Edited private note', recovered.key)
  await removeNotesPassword('new password')
  assert.equal(store[date].notes, 'Edited private note')
  assert.deepEqual(store.quotes, ['Other record'])
})

test('migrates legacy note locks and recovers a legacy pattern before encrypting', async () => {
  store = {
    masterPasswordHash: sha('old password'),
    masterPasswordRecoveryPatternHash: sha('1,2,3,4'),
    [date]: { notes: 'A legacy locked note', isLocked: true },
    '2026-12-17': { notes: 'A public note' }
  }
  const migrated = await changeNotesPassword({ current: '1,2,3,4', password: 'upgraded password', hint: '', recovery: true })
  assert.ok(migrated.recoveryCode)
  assert.equal(await openNote(date, migrated.key), 'A legacy locked note')
  assert.equal(store.masterPasswordHash, undefined)
  assert.equal(store[date].notes, undefined)
  assert.equal(store['2026-12-17'].notes, 'A public note')
})

test('encrypts Money records and keeps later ledger edits encrypted', async () => {
  store = {}
  const money = createEmptyPFLSData()
  money.transactions.push({ id: 'test', date, time: '10:00', direction: 'out', amountPaise: 3550, description: 'Coffee receipt' })
  const encrypted = await protectPFLS(money, 'money password')
  assert.equal(encrypted.protected, true)
  assert.equal(JSON.stringify(store).includes('Coffee receipt'), false)
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(store, null))).data, store)
  lockPFLS()
  assert.equal((await loadPFLSData()).locked, true)
  await assert.rejects(savePFLSData(money), /Unlock/)
  await assert.rejects(unlockPFLS('wrong password'), /Incorrect/)
  const unlocked = await unlockPFLS('money password')
  assert.equal(unlocked.transactions[0].amountPaise, 3550)
  unlocked.transactions[0].description = 'Updated private receipt'
  const withNote = changeMoneyNote(unlocked, 'add-money-note', { id: 'note', title: 'Private notebook', text: 'Gave ₹100\nGave ₹50 extra' })
  await savePFLSData(withNote)
  assert.equal(JSON.stringify(store).includes('Updated private receipt'), false)
  assert.equal(JSON.stringify(store).includes('Private notebook'), false)
  lockPFLS()
  const reopened = await unlockPFLS('money password')
  assert.equal(reopened.transactions[0].description, 'Updated private receipt')
  assert.deepEqual(reopened.moneyNotes, withNote.moneyNotes)
  await unprotectPFLS(reopened, 'money password')
  assert.equal((await loadPFLSData()).locked, undefined)
  assert.equal(store.pfls.transactions[0].description, 'Updated private receipt')
  assert.deepEqual(store.pfls.moneyNotes, withNote.moneyNotes)
})

test('week rollover keeps a repeating alarm in the future and archived expenses do not affect balances', () => {
  const now = new Date(2026, 11, 16, 20, 0)
  const next = new Date(nextAlarm('06:30', [now.getDay()], now))
  assert.equal(next.getDay(), now.getDay())
  assert.equal(next.getHours(), 6)
  assert.equal(next.getDate(), 23)
  const rows = calculateRunningBalances([
    { id: 'purchase', date, time: '10:00', direction: 'out', amountPaise: 3550 },
    { id: 'archive', date, time: '11:00', direction: 'out', amountPaise: 100, deletedAt: 'yes' }
  ], 10_000)
  assert.deepEqual([...rows], [['purchase', 6450]])
})
