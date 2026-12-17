import { recordMoneyChange } from './moneyHistory.js'

const linkedDescriptions = {
  'loan-lent': name => 'Money lent to ' + name,
  'loan-borrowed': name => 'Money borrowed from ' + name,
  'loan-repayment-received': name => 'Repayment received from ' + name,
  'loan-repayment-paid': name => 'Repaid ' + name
}

const deletedDescriptions = {
  'loan-lent': 'Money lent',
  'loan-borrowed': 'Money borrowed',
  'loan-repayment-received': 'Repayment received',
  'loan-repayment-paid': 'Repayment made'
}

export function profilesWithLoans(data) {
  const profiles = new Map(data.people.map(person => [person.id, person]))
  for (const loan of data.loans) {
    if (!profiles.has(loan.personId)) {
      profiles.set(loan.personId, { id: loan.personId, name: 'Deleted profile', removed: true, firstLoanDate: loan.date })
    } else {
      const profile = profiles.get(loan.personId)
      if (profile.removed && loan.date < profile.firstLoanDate) {
        profiles.set(loan.personId, { ...profile, firstLoanDate: loan.date })
      }
    }
  }
  return [...profiles.values()]
}

export function deleteProfile(data, personId) {
  const person = data.people.find(item => item.id === personId)
  if (!person) throw new Error('This profile is already gone.')
  const relatedLoans = new Set(data.loans.filter(loan => loan.personId === personId).map(loan => loan.id))
  const renamed = new Map()
  const transactions = data.transactions.map(transaction => {
    if (transaction.personId !== personId && !relatedLoans.has(transaction.relatedLoanId)) return transaction
    const generated = linkedDescriptions[transaction.type]?.(person.name)
    const description = generated && transaction.description === generated
      ? deletedDescriptions[transaction.type] : transaction.description
    if (description !== transaction.description) renamed.set(transaction.id, description)
    const { personName, ...entry } = transaction
    return { ...entry, description }
  })
  const auditEvents = (data.auditEvents ?? []).map(entry => {
    if (entry.personId === personId || relatedLoans.has(entry.loanId) || renamed.has(entry.transactionId)) {
      const { personName, label, previousLabel, ...event } = entry
      return event
    }
    return entry
  })
  return recordMoneyChange({
    ...data,
    people: data.people.filter(item => item.id !== personId),
    transactions,
    auditEvents
  }, 'permanently-delete-person', { personId })
}
