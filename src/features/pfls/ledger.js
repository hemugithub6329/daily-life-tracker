export const compareTransactions = (first, second) =>
  first.date.localeCompare(second.date) ||
  first.time.localeCompare(second.time) ||
  String(first.createdAt || '').localeCompare(String(second.createdAt || '')) ||
  first.id.localeCompare(second.id)

export const calculateRunningBalances = (transactions, openingBalance) => {
  const balances = new Map()
  let runningBalance = openingBalance

  transactions
    .filter(transaction => !transaction.deletedAt)
    .sort(compareTransactions)
    .forEach(transaction => {
      if (transaction.direction === 'in') runningBalance += transaction.amountPaise
      else if (transaction.direction === 'out') runningBalance -= transaction.amountPaise
      balances.set(transaction.id, runningBalance)
    })

  return balances
}

export const transactionMonth = transaction => transaction.date.slice(0, 7)

export function monthlyLedger(data, month) {
  const rows = (data?.transactions ?? []).filter(transaction => transactionMonth(transaction) === month)
  const active = rows.filter(transaction => !transaction.deletedAt)
  const archived = rows.filter(transaction => transaction.deletedAt)
  const openingBalance = data?.openingAmounts?.[month] ?? null
  let moneyIn = 0
  let moneyOut = 0
  for (const transaction of active) {
    if (transaction.direction === 'in') moneyIn += transaction.amountPaise
    if (transaction.direction === 'out') moneyOut += transaction.amountPaise
  }
  const net = moneyIn - moneyOut
  const balances = openingBalance === null ? new Map() : calculateRunningBalances(active, openingBalance)
  return {
    active: active.sort((a, b) => compareTransactions(b, a)),
    archived: archived.sort((a, b) => compareTransactions(b, a)),
    openingBalance, moneyIn, moneyOut, net, balances,
    remaining: openingBalance === null ? null : openingBalance + net
  }
}
