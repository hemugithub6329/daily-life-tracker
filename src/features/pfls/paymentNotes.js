import { recordMoneyChange } from './moneyHistory.js'

export const paymentNoteLabel = ({ person, direction }) => direction === 'pay' ? 'I owe ' + person : person + ' owes me'

export function validPaymentNotes(notes) {
  return Array.isArray(notes) && notes.every(item => item && typeof item.id === 'string' && item.id.trim() &&
    typeof item.person === 'string' && item.person.trim() && item.person.length <= 100 &&
    ['pay', 'receive'].includes(item.direction) && typeof item.note === 'string' && item.note.length <= 400 &&
    (item.amountPaise === null || (Number.isSafeInteger(item.amountPaise) && item.amountPaise > 0))) &&
    new Set(notes.map(item => item.id)).size === notes.length
}

export function changePaymentNote(data, action, item) {
  const notes = data.paymentNotes ?? []
  const exists = notes.some(note => note.id === item.id)
  let next
  switch (action) {
    case 'add-payment-note':
    case 'restore-payment-note':
      if (exists) throw new Error('This payment note is already in your list.')
      next = [...notes, item]
      break
    case 'edit-payment-note':
      if (!exists) throw new Error('This payment note is no longer in your list.')
      next = notes.map(note => note.id === item.id ? item : note)
      break
    case 'complete-payment-note':
    case 'delete-payment-note':
      if (!exists) throw new Error('This payment note is no longer in your list.')
      next = notes.filter(note => note.id !== item.id)
      break
    default:
      throw new Error('Unknown payment note action.')
  }
  if (!validPaymentNotes(next)) throw new Error('Check the payment note details and try again.')
  return recordMoneyChange({ ...data, paymentNotes: next }, action, {
    label: paymentNoteLabel(item),
    amountPaise: item.amountPaise
  })
}
