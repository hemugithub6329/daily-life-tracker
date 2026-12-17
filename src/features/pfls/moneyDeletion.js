const olderLoanEvent = (event, transaction) => {
  if (event.transactionId || !transaction.relatedLoanId || event.loanId !== transaction.relatedLoanId) return false
  if (event.action === 'create-loan') return ['loan-lent', 'loan-borrowed'].includes(transaction.type)
  return event.action === 'record-repayment' && transaction.type?.startsWith('loan-repayment-') &&
    event.amountPaise === transaction.amountPaise &&
    Math.abs(Date.parse(event.createdAt) - Date.parse(transaction.createdAt)) < 1000
}

export function deleteTransactions(data, ids = null) {
  const removed = ids ? data.transactions.filter(item => ids.has(item.id)) : data.transactions
  const removedIds = new Set(removed.map(item => item.id))
  const removedLoanEntries = new Map()
  for (const item of removed) {
    if (!item.relatedLoanId) continue
    const entries = removedLoanEntries.get(item.relatedLoanId) ?? []
    entries.push(item)
    removedLoanEntries.set(item.relatedLoanId, entries)
  }
  return {
    ...data,
    transactions: data.transactions.filter(item => !removedIds.has(item.id)),
    hiddenHistoryBackfill: (data.hiddenHistoryBackfill ?? []).filter(key =>
      !key.startsWith('transaction-') || !removedIds.has(key.slice('transaction-'.length))
    ),
    auditEvents: data.auditEvents.flatMap(event => {
      if ((!ids && (event.transactionId || event.action === 'import-transactions')) ||
          removedIds.has(event.transactionId) ||
          removedLoanEntries.get(event.loanId)?.some(item => olderLoanEvent(event, item))) return []
      if (!Array.isArray(event.transactionIds)) return [event]
      const transactionIds = ids ? event.transactionIds.filter(id => !removedIds.has(id)) : []
      return transactionIds.length ? [{ ...event, transactionIds }] : []
    })
  }
}

export function deleteLoans(data, loanIds) {
  const transactionIds = new Set(data.transactions.filter(item => loanIds.has(item.relatedLoanId)).map(item => item.id))
  const withoutTransactions = deleteTransactions(data, transactionIds)
  return {
    ...withoutTransactions,
    loans: data.loans.filter(item => !loanIds.has(item.id)),
    loanRepayments: data.loanRepayments.filter(item => !loanIds.has(item.loanId)),
    auditEvents: withoutTransactions.auditEvents.filter(event => !loanIds.has(event.loanId))
  }
}

export function clearPeopleAndLoans(data) {
  const loanIds = new Set([
    ...data.loans.map(item => item.id),
    ...data.loanRepayments.map(item => item.loanId),
    ...data.transactions.map(item => item.relatedLoanId)
  ].filter(Boolean))
  const withoutLoans = deleteLoans(data, loanIds)
  return {
    ...withoutLoans,
    people: [],
    loanRepayments: [],
    auditEvents: withoutLoans.auditEvents.filter(event => !event.personId && !event.loanId)
  }
}
