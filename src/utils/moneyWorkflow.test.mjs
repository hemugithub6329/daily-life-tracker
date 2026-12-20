import assert from 'node:assert/strict'
import test from 'node:test'
import { monthlyLedger } from '../features/pfls/ledger.js'
import { formatINR } from '../features/pfls/money.js'
import { clearMoneyHistory, deleteHistoryEntry, moneyHistory, recordMoneyChange, transactionDetails } from '../features/pfls/moneyHistory.js'
import { deleteProfile, profilesWithLoans } from '../features/pfls/people.js'
import { clearPeopleAndLoans, deleteLoans, deleteTransactions } from '../features/pfls/moneyDeletion.js'
import { createEmptyPFLSData } from '../features/pfls/storage.js'
import { simpleInterest } from '../features/pfls/interest.js'
import { changePaymentNote } from '../features/pfls/paymentNotes.js'
import { changeMoneyNote } from '../features/pfls/moneyNotes.js'
import { makeBackup, readBackup } from './backupFormat.mjs'

const transaction = (id, direction, amountPaise, overrides = {}) => ({
  id, direction, amountPaise, time: '12:00', date: '2026-12-02', description: id, ...overrides
})

test('simple interest converts between rate periods and terms and rounds to the nearest paise once', () => {
  const base = { principalPaise: 1000000, rate: '1.5', ratePeriod: 'month', duration: '6', durationUnit: 'month' }
  assert.deepEqual(simpleInterest(base), { interestPaise: 90000, totalPaise: 1090000 })
  assert.deepEqual(simpleInterest({ ...base, rate: '18', ratePeriod: 'year' }), simpleInterest(base))
  assert.deepEqual(simpleInterest({ ...base, duration: '.5', durationUnit: 'year' }), simpleInterest(base))
  assert.deepEqual(simpleInterest({ ...base, rate: '0' }), { interestPaise: 0, totalPaise: 1000000 })
  assert.deepEqual(simpleInterest({ ...base, principalPaise: 100, rate: '.5', duration: '1' }), { interestPaise: 1, totalPaise: 101 })
  assert.equal(simpleInterest({ ...base, rate: '-1.5' }), null)
  assert.equal(simpleInterest({ ...base, duration: '0' }), null)
  assert.equal(simpleInterest({ ...base, rate: '1e3' }), null)
  assert.equal(simpleInterest({ ...base, principalPaise: Number.MAX_SAFE_INTEGER }), null)
})

test('payment notes survive backups and can be edited, cleared, and restored without affecting balances', () => {
  const initial = { ...createEmptyPFLSData(), transactions: [transaction('salary', 'in', 20000)] }
  const owed = { id: 'pay', person: 'Asha', direction: 'pay', amountPaise: null, note: 'Lunch' }
  const receivable = { id: 'receive', person: 'Ravi', direction: 'receive', amountPaise: 15000, note: 'Books' }
  const added = changePaymentNote(changePaymentNote(initial, 'add-payment-note', owed), 'add-payment-note', receivable)
  const revised = { ...receivable, amountPaise: 12500 }
  const edited = changePaymentNote(added, 'edit-payment-note', revised)
  const cleared = changePaymentNote(edited, 'complete-payment-note', owed)
  assert.deepEqual(cleared.paymentNotes, [revised])
  assert.equal(monthlyLedger(cleared, '2026-12').net, 20000)
  const restored = changePaymentNote(cleared, 'restore-payment-note', owed)
  assert.deepEqual(restored.paymentNotes, [revised, owed])
  assert.equal(moneyHistory(restored).filter(item => item.group === 'Payment notes').length, 5)
  const backup = makeBackup({ pfls: restored }, null)
  assert.deepEqual(readBackup(JSON.stringify(backup)).data.pfls.paymentNotes, [revised, owed])
  assert.throws(() => readBackup(JSON.stringify({ pfls: { ...restored, paymentNotes: [owed, owed] } })), /invalid data for pfls/)
  assert.deepEqual(changePaymentNote(restored, 'delete-payment-note', owed).paymentNotes, [revised])
  assert.throws(() => changePaymentNote(cleared, 'edit-payment-note', owed), /no longer in your list/)
})

test('money notes support multiple entries, appended details, editing, deletion and backup recovery', () => {
  const initial = { ...createEmptyPFLSData(), transactions: [transaction('salary', 'in', 20000)] }
  const reminder = { id: 'pay', person: 'Asha', direction: 'pay', amountPaise: null, note: '' }
  initial.paymentNotes.push(reminder)
  delete initial.moneyNotes // The previous version did not have this field.
  const first = { id: 'a', title: 'Ravi', text: 'Gave ₹2,000' }
  const second = { id: 'b', title: '', text: 'Remember the receipt.' }
  const added = changeMoneyNote(changeMoneyNote(initial, 'add-money-note', first), 'add-money-note', second)
  const edited = changeMoneyNote(added, 'edit-money-note', { ...first, text: first.text + '\nGave ₹500 extra' }, new Date('2026-12-21'))
  const saved = edited.moneyNotes[0]
  assert.equal(saved.text, 'Gave ₹2,000\nGave ₹500 extra')
  assert.equal(saved.createdAt, added.moneyNotes[0].createdAt)
  assert.equal(saved.updatedAt, '2026-12-21T00:00:00.000Z')
  assert.equal(monthlyLedger(edited, '2026-12').net, 20000)
  assert.deepEqual(edited.paymentNotes, [reminder])
  const deleted = changeMoneyNote(edited, 'delete-money-note', saved)
  assert.equal(deleted.moneyNotes.length, 1)
  const restored = changeMoneyNote(deleted, 'restore-money-note', saved)
  assert.deepEqual(restored.moneyNotes, [edited.moneyNotes[1], saved])
  assert.equal(moneyHistory(restored).filter(event => event.group === 'Payment notes').length, 5)
  assert.deepEqual(readBackup(JSON.stringify(makeBackup({ pfls: restored }, null))).data.pfls.moneyNotes, restored.moneyNotes)
  assert.throws(() => readBackup(JSON.stringify({ pfls: { ...restored, moneyNotes: [saved, saved] } })), /invalid data for pfls/)
  assert.throws(() => changeMoneyNote(restored, 'add-money-note', first), /already saved/)
  assert.throws(() => changeMoneyNote(deleted, 'edit-money-note', saved), /has been deleted/)
})

test('both legacy ledgers share the same dated totals and one optional starting balance', () => {
  const data = {
    ...createEmptyPFLSData(),
    transactions: [
      transaction('salary', 'in', 50000, { mode: 'normal', month: '2026-11' }),
      transaction('books', 'out', 20000, { mode: 'initial', time: '13:00' }),
      transaction('cash withdrawal', 'internal', 10000, { time: '14:00' }),
      transaction('archived', 'out', 15000, { mode: 'normal', deletedAt: '2026-12-03' }),
      transaction('another month', 'in', 90000, { date: '2027-01-01', month: '2026-12' })
    ]
  }
  const withoutOpening = monthlyLedger(data, '2026-12')
  assert.deepEqual(withoutOpening.active.map(row => row.id), ['cash withdrawal', 'books', 'salary'])
  assert.deepEqual(withoutOpening.archived.map(row => row.id), ['archived'])
  assert.equal(withoutOpening.moneyIn, 50000)
  assert.equal(withoutOpening.moneyOut, 20000)
  assert.equal(withoutOpening.net, 30000)
  assert.equal(withoutOpening.remaining, null)
  assert.equal(withoutOpening.balances.size, 0)

  data.openingAmounts['2026-12'] = 0
  assert.equal(monthlyLedger(data, '2026-12').remaining, 30000)
  data.openingAmounts['2026-12'] = 100000
  const withOpening = monthlyLedger(data, '2026-12')
  assert.equal(withOpening.remaining, 130000)
  assert.equal(withOpening.balances.get('salary'), 150000)
  assert.equal(withOpening.balances.get('books'), 130000)
  assert.equal(withOpening.balances.get('cash withdrawal'), 130000)
  assert.equal(monthlyLedger(data, '2027-01').openingBalance, null)
})

test('History includes legacy balance changes, legacy entries, edited amounts, and cleared balances', () => {
  const oldExpense = transaction('books', 'out', 20000)
  const changedExpense = { ...oldExpense, amountPaise: 25000 }
  const data = {
    ...createEmptyPFLSData(),
    transactions: [changedExpense, transaction('old salary', 'in', 50000)],
    openingAmounts: {},
    auditEvents: [{ id: 'old', action: 'change-opening-amount', month: '2026-12', amountPaise: 100000, createdAt: '2026-12-01' }]
  }
  const withExpense = recordMoneyChange(data, 'create-transaction', transactionDetails(oldExpense), new Date('2026-12-02'))
  const withEdit = recordMoneyChange(withExpense, 'edit-transaction', {
    ...transactionDetails(changedExpense), previousAmountPaise: oldExpense.amountPaise
  }, new Date('2026-12-03'))
  const final = recordMoneyChange(withEdit, 'set-opening-balance', {
    month: '2026-12', amountPaise: null, previousAmountPaise: 100000
  }, new Date('2026-12-04'))
  const history = moneyHistory(final)
  assert.equal(history[0].title, 'Starting balance cleared')
  assert.match(history[0].value, /Cleared$/)
  assert.equal(history[1].value, formatINR(20000) + ' → ' + formatINR(25000))
  assert.equal(history.find(event => event.id === 'old').value, formatINR(100000))
  assert.equal(history.filter(event => event.transactionId === 'books').length, 2)
  assert.equal(history.find(event => event.transactionId === 'old salary').title, 'Income recorded')
})

test('deleting an archived profile preserves the linked cash flow and outstanding loan', () => {
  const person = { id: 'person', name: 'Mira', contact: 'Test contact', archivedAt: '2026-12-03' }
  const loan = { id: 'loan', personId: person.id, direction: 'lent', date: '2026-12-02', outstandingPaise: 8000 }
  const cashFlow = transaction('loan-entry', 'out', 10000, {
    personId: person.id, personName: person.name, relatedLoanId: loan.id, type: 'loan-lent', description: 'Money lent to Mira'
  })
  const repayment = transaction('repayment-entry', 'in', 2000, {
    personId: person.id, relatedLoanId: loan.id, type: 'loan-repayment-received', description: 'Repayment received from Mira'
  })
  const data = recordMoneyChange({
    ...createEmptyPFLSData(), people: [person], loans: [loan], transactions: [cashFlow, repayment],
    loanRepayments: [{ id: 'repayment', loanId: loan.id, amountPaise: 2000 }]
  }, 'create-loan', { ...transactionDetails(cashFlow), loanId: loan.id, personId: person.id })

  assert.throws(() => deleteProfile(data, 'missing'), /already gone/)
  assert.deepEqual(deleteProfile({ ...data, people: [{ ...person, archivedAt: null }] }, person.id).people, [])
  const deleted = deleteProfile(data, person.id)
  assert.deepEqual(deleted.people, [])
  assert.equal(deleted.transactions[0].description, 'Money lent')
  assert.equal(deleted.transactions[1].description, 'Repayment received')
  assert.equal(monthlyLedger(deleted, '2026-12').net, -8000)
  assert.deepEqual(deleted.loans, data.loans)
  assert.deepEqual(deleted.loanRepayments, data.loanRepayments)
  assert.equal(profilesWithLoans(deleted)[0].removed, true)
  assert.ok(!JSON.stringify(deleted).includes(person.name))
  assert.ok(moneyHistory(deleted).some(event => event.title === 'Profile permanently deleted'))
})

test('permanently deleted transactions disappear from both the ledger and history', () => {
  const row = transaction('delete', 'out', 2500)
  const kept = transaction('keep', 'in', 7000)
  const initial = recordMoneyChange({
    ...createEmptyPFLSData(), transactions: [row, kept],
    openingAmounts: { '2026-12': 12000 }
  }, 'create-transaction', transactionDetails(row))
  const changed = recordMoneyChange(initial, 'bulk-recategorize', { transactionIds: [row.id, kept.id], value: 'Books' })
  const deleted = deleteTransactions(changed, new Set([row.id]))
  assert.deepEqual(deleted.transactions, [kept])
  assert.deepEqual(deleted.auditEvents[0].transactionIds, [kept.id])
  assert.ok(!moneyHistory(deleted).some(event => event.transactionId === row.id))
  const oldDeletion = recordMoneyChange(initial, 'permanently-delete-transaction', { transactionId: row.id })
  assert.ok(!moneyHistory(oldDeletion).some(event => event.transactionId === row.id))

  const cleared = deleteTransactions(deleted)
  assert.deepEqual(cleared.transactions, [])
  assert.deepEqual(cleared.openingAmounts, initial.openingAmounts)
  assert.equal(moneyHistory(cleared).filter(event => event.group === 'Transactions').length, 0)
})

test('cleared history stays empty while existing records remain and later actions are logged', () => {
  const row = transaction('legacy', 'out', 800)
  const initial = {
    ...createEmptyPFLSData(), transactions: [row], openingAmounts: { '2026-12': 13000 }
  }
  const legacy = moneyHistory(initial).find(event => event.transactionId === row.id)
  assert.equal(moneyHistory(deleteHistoryEntry(initial, legacy)).some(event => event.transactionId === row.id), false)
  const created = recordMoneyChange(initial, 'create-transaction', transactionDetails(row))
  const entry = moneyHistory(created).find(event => event.transactionId === row.id)
  assert.equal(moneyHistory(deleteHistoryEntry(created, entry)).some(event => event.transactionId === row.id), false)
  const cleared = clearMoneyHistory(created)
  assert.deepEqual(moneyHistory(cleared), [])
  assert.deepEqual(cleared.transactions, [row])
  assert.equal(monthlyLedger(cleared, '2026-12').remaining, 12200)
  const restored = readBackup(JSON.stringify(makeBackup({ pfls: cleared }, null))).data.pfls
  assert.deepEqual(moneyHistory(restored), [])
  assert.equal(moneyHistory(recordMoneyChange(restored, 'restore-transaction', transactionDetails(row))).length, 1)
})

test('loan cleanup removes repayments, linked cash entries and activity while preserving independent transactions', () => {
  const loan = { id: 'loan', personId: 'person' }
  const related = transaction('linked', 'out', 5000, { relatedLoanId: loan.id })
  const independent = transaction('independent', 'in', 8000)
  const data = recordMoneyChange({
    ...createEmptyPFLSData(), people: [{ id: 'person', name: 'Asha' }],
    loans: [loan], loanRepayments: [{ loanId: loan.id }], transactions: [related, independent]
  }, 'create-loan', { ...transactionDetails(related), loanId: loan.id, personId: loan.personId })
  const deleted = deleteLoans(data, new Set([loan.id]))
  assert.deepEqual(deleted.loanRepayments, [])
  assert.deepEqual(deleted.loans, [])
  assert.deepEqual(deleted.auditEvents, [])
  assert.deepEqual(deleted.transactions, [independent])
  assert.deepEqual(clearPeopleAndLoans(data).people, [])
  const legacy = clearPeopleAndLoans({ ...data, loans: [] })
  assert.deepEqual(legacy.loanRepayments, [])
  assert.deepEqual(legacy.transactions, [independent])
})
