import { formatINR, formatLedgerMonth } from './money.js'

export const moneyId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('')

export function recordMoneyChange(data, action, details = {}, now = new Date()) {
  return {
    ...data,
    auditEvents: [...(data.auditEvents ?? []), {
      id: moneyId(), action, createdAt: now.toISOString(), ...details
    }]
  }
}

export const transactionDetails = transaction => ({
  transactionId: transaction.id,
  label: transaction.description || transaction.category,
  direction: transaction.direction,
  amountPaise: transaction.amountPaise,
  transactionDate: transaction.date
})

export const directionLabel = direction => (
  { in: 'Income', out: 'Expense', internal: 'Transfer between your own accounts' }[direction] || 'Transaction'
)

export function transactionEdits(previous, next) {
  const fields = {
    direction: 'Type', date: 'Date', time: 'Time',
    category: 'Category', paymentMethod: 'Payment method', notes: 'Notes'
  }
  const changes = Object.entries(fields).filter(([field]) => previous[field] !== next[field]).map(([field, label]) => {
    if (field === 'notes') return 'Notes updated'
    const display = value => field === 'direction' ? directionLabel(value) : value || 'None'
    return label + ' · ' + display(previous[field]) + ' → ' + display(next[field])
  })
  return { previousAmountPaise: previous.amountPaise, previousLabel: previous.description || previous.category, changes }
}

function amountChange(previous, next) {
  if (previous === null || previous === undefined) return formatINR(next)
  return formatINR(previous) + ' → ' + formatINR(next)
}

const createsTransaction = new Set(['create-transaction', 'create-loan', 'record-repayment'])
const savesBalance = new Set(['set-opening-balance', 'change-opening-amount'])
const backfillKey = event => createsTransaction.has(event.action) && event.transactionId
  ? 'transaction-' + event.transactionId
  : savesBalance.has(event.action) && event.month ? 'balance-' + event.month : null

export function clearMoneyHistory(data) {
  return { ...data, auditEvents: [], historyBackfillDisabled: true, hiddenHistoryBackfill: [] }
}

export function deleteHistoryEntry(data, event) {
  const key = event.auditIndex === undefined ? event.id : backfillKey(event)
  const hidden = new Set(data.hiddenHistoryBackfill ?? [])
  if (key && !data.historyBackfillDisabled) hidden.add(key)
  return {
    ...data,
    auditEvents: data.auditEvents.filter((_, index) => index !== event.auditIndex),
    hiddenHistoryBackfill: [...hidden]
  }
}

export function moneyHistory(data) {
  const audit = data.auditEvents ?? []
  const transactions = new Map(data.transactions.map(item => [item.id, item]))
  const people = new Map(data.people.map(person => [person.id, person.name]))
  const loans = new Map(data.loans.map(loan => [loan.id, loan]))
  const removed = new Set(audit.filter(entry => entry.action === 'permanently-delete-transaction').map(entry => entry.transactionId))
  const hidden = new Set(data.hiddenHistoryBackfill ?? [])
  const added = new Set(audit.filter(entry => createsTransaction.has(entry.action))
    .map(entry => entry.transactionId))
  const historicalEntries = data.historyBackfillDisabled ? [] : data.transactions.filter(transaction =>
    !added.has(transaction.id) && !hidden.has('transaction-' + transaction.id)
  ).map(transaction => ({
    id: 'transaction-' + transaction.id,
    action: 'saved-transaction',
    createdAt: transaction.createdAt || transaction.date,
    ...transactionDetails(transaction)
  }))
  const balanceMonths = new Set(audit.filter(entry => savesBalance.has(entry.action)).map(entry => entry.month))
  const historicalBalances = data.historyBackfillDisabled ? [] : Object.entries(data.openingAmounts)
    .filter(([month]) => !balanceMonths.has(month) && !hidden.has('balance-' + month))
    .map(([month, amountPaise]) => ({
      id: 'balance-' + month, action: 'set-opening-balance', month, amountPaise, createdAt: month + '-01'
    }))

  return [...audit.map((entry, auditIndex) => ({ ...entry, auditIndex })), ...historicalEntries, ...historicalBalances].flatMap(entry => {
    if (entry.transactionId && removed.has(entry.transactionId)) return []
    const row = transactions.get(entry.transactionId)
    const loan = loans.get(entry.loanId)
    const name = people.get(entry.personId || loan?.personId)
    const direction = entry.direction || row?.direction
    const amount = entry.amountPaise ?? row?.amountPaise
    const detail = entry.label || row?.description || row?.category
    let group = 'Transactions'
    let title
    let description = detail
    let value = Number.isSafeInteger(amount) ? formatINR(amount) : ''
    switch (entry.action) {
      case 'saved-transaction': title = directionLabel(direction) + ' recorded'; break
      case 'create-transaction': title = directionLabel(direction) + ' added'; break
      case 'edit-transaction':
        title = 'Transaction edited'
        if (Number.isSafeInteger(amount) && entry.previousAmountPaise !== amount) {
          value = amountChange(entry.previousAmountPaise, amount)
        }
        if (entry.previousLabel && entry.previousLabel !== detail) {
          description = entry.previousLabel + ' → ' + (detail || 'Transaction')
        }
        break
      case 'delete-transaction': title = 'Transaction archived'; break
      case 'restore-transaction': title = 'Transaction restored'; break
      case 'bulk-recategorize':
        title = 'Categories updated'
        description = (entry.transactionIds?.length ?? 0) + ' transactions · ' + (entry.value || 'Category updated')
        break
      case 'import-transactions':
        title = 'Transactions imported'
        description = Number.isInteger(entry.count) ? entry.count + ' transactions' : undefined
        break
      case 'change-opening-amount':
      case 'set-opening-balance':
        group = 'Starting balances'
        title = entry.amountPaise === null ? 'Starting balance cleared' : 'Starting balance saved'
        description = entry.month ? formatLedgerMonth(entry.month) : undefined
        value = Number.isSafeInteger(amount ?? entry.value) ? amountChange(entry.previousAmountPaise, amount ?? entry.value)
          : Number.isSafeInteger(entry.previousAmountPaise) ? formatINR(entry.previousAmountPaise) + ' → Cleared' : ''
        break
      case 'create-person':
      case 'delete-person':
      case 'restore-person':
      case 'permanently-delete-person':
        group = 'People & loans'
        title = {
          'create-person': 'Person added', 'delete-person': 'Person archived',
          'restore-person': 'Person restored', 'permanently-delete-person': 'Profile permanently deleted'
        }[entry.action]
        description = name
        break
      case 'create-loan':
      case 'record-repayment':
        group = 'People & loans'
        title = entry.action === 'create-loan'
          ? (loan?.direction === 'lent' ? 'Loan given' : 'Loan recorded')
          : 'Repayment recorded'
        description = name || 'Loan record'
        if (!value && Number.isSafeInteger(loan?.principalPaise) && entry.action === 'create-loan') value = formatINR(loan.principalPaise)
        break
      case 'add-payment-note':
      case 'edit-payment-note':
      case 'complete-payment-note':
      case 'delete-payment-note':
      case 'restore-payment-note':
        group = 'Payment notes'
        title = {
          'add-payment-note': 'Payment note added', 'edit-payment-note': 'Payment note edited',
          'complete-payment-note': 'Payment note cleared', 'delete-payment-note': 'Payment note deleted',
          'restore-payment-note': 'Payment note restored'
        }[entry.action]
        break
      case 'add-money-note':
      case 'edit-money-note':
      case 'delete-money-note':
      case 'restore-money-note':
        group = 'Payment notes'
        title = {
          'add-money-note': 'Money note added', 'edit-money-note': 'Money note updated',
          'delete-money-note': 'Money note deleted', 'restore-money-note': 'Money note restored'
        }[entry.action]
        break
      case 'add-category':
      case 'add-payment-method':
      case 'update-preferences':
      case 'import-money-backup':
      case 'protect-money':
      case 'unprotect-money':
        group = 'Money settings'
        title = {
          'add-category': 'Category added', 'add-payment-method': 'Payment method added', 'update-preferences': 'Preferences saved',
          'import-money-backup': 'Money backup restored', 'protect-money': 'Money password enabled', 'unprotect-money': 'Money password removed'
        }[entry.action]
        break
      default: return []
    }
    const changes = Array.isArray(entry.changes) ? entry.changes.filter(change => typeof change === 'string') : []
    return [{ ...entry, transactionDate: entry.transactionDate || row?.date, title, group, description, value, changes }]
  }).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
}
