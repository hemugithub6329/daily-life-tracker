import { recordMoneyChange } from './moneyHistory.js'

export const moneyNoteTitle = note => note.title || 'Untitled note'

const validTimestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

export function validMoneyNotes(notes) {
  return Array.isArray(notes) && notes.every(note => note && typeof note.id === 'string' && note.id.trim() &&
    typeof note.title === 'string' && note.title.length <= 120 && typeof note.text === 'string' && note.text.trim() &&
    validTimestamp(note.createdAt) && validTimestamp(note.updatedAt)) &&
    new Set(notes.map(note => note.id)).size === notes.length
}

export function changeMoneyNote(data, action, item, now = new Date()) {
  const notes = data.moneyNotes ?? []
  const previous = notes.find(note => note.id === item.id)
  const timestamp = now.toISOString()
  let next
  switch (action) {
    case 'add-money-note':
    case 'restore-money-note':
      if (previous) throw new Error('This money note is already saved.')
      next = [...notes, action === 'add-money-note' ? { ...item, createdAt: timestamp, updatedAt: timestamp } : item]
      break
    case 'edit-money-note':
      if (!previous) throw new Error('This money note has been deleted.')
      next = notes.map(note => note.id === item.id ? { ...previous, title: item.title, text: item.text, updatedAt: timestamp } : note)
      break
    case 'delete-money-note':
      if (!previous) throw new Error('This money note has been deleted.')
      next = notes.filter(note => note.id !== item.id)
      break
    default:
      throw new Error('Unknown money note action.')
  }
  if (!validMoneyNotes(next)) throw new Error('Check the money note and try again.')
  return recordMoneyChange({ ...data, moneyNotes: next }, action, { label: moneyNoteTitle(item) }, now)
}
