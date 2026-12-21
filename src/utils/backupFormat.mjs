import { validPaymentNotes } from '../features/pfls/paymentNotes.js'
import { validMoneyNotes } from '../features/pfls/moneyNotes.js'
import { checklistCheckFields } from './dailyChecklist.js'

const format = 'daily-life-tracker'
const version = 1
const legacyDate = /^\d{4}-\d{2}-\d{2}$/
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const lists = new Set([
  'fixedHabitsList', 'customHabits', 'quotes', 'customMisfitsSubjects',
  'customPSIRSeasons', 'customPYQYears', 'customMockTests', 'trackerSections'
])
const records = new Set([
  'countdown', 'goals', 'misfitsEpisodes', 'psirEpisodes', 'pyqEpisodes',
  'mockEpisodes', 'trackerCustomCategories', 'trackerCustomEpisodes', 'notesVault'
])
const strings = new Set(['masterPasswordHash', 'masterPasswordHint', 'masterPasswordRecoveryPatternHash', 'timeQuote'])
const safeKey = key => !['__proto__', 'prototype', 'constructor'].includes(key)
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const arrayOf = (value, valid) => Array.isArray(value) && value.every(valid)
const optional = (value, valid) => value === undefined || valid(value)
const string = value => typeof value === 'string'
const cipher = value => object(value) && /^[a-z0-9+/]{16}$/i.test(value.iv)
  && string(value.data) && value.data.length >= 24 && value.data.length % 4 === 0
const wrapper = value => cipher(value) && /^[a-z0-9+/]{22}==$/i.test(value.salt)
const date = value => string(value) && legacyDate.test(value)
  && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value
const safeDate = value => {
  try { return date(value) } catch { return false }
}
const uniqueIds = value => arrayOf(value, id => string(id) && id.trim()) && new Set(value).size === value.length
const validChecklistPlans = value => object(value) && Object.entries(value).every(([kind, plans]) =>
  Object.hasOwn(checklistCheckFields, kind) && arrayOf(plans, plan => object(plan) && safeDate(plan.date)
    && arrayOf(plan.items, item => object(item) && string(item.id) && item.id.trim() && string(item.text) && item.text.trim())
    && new Set(plan.items.map(item => item.id)).size === plan.items.length)
  && new Set(plans.map(plan => plan.date)).size === plans.length)
const trackerItem = value => object(value)
  && ((string(value.id) && value.id.length > 0) || Number.isSafeInteger(value.id))
  && optional(value.name, string)
  && optional(value.libraryId, id => string(id) && /^[a-z0-9-]{36}$/.test(id))
const trackerCard = value => object(value) && string(value.id) && value.id.length > 0
  && (value.deleted === true || (string(value.name) && optional(value.items, items => arrayOf(items, trackerItem))
    && optional(value.papers, papers => arrayOf(papers, trackerItem))))
const trackerSection = value => object(value) && string(value.id) && value.id.length > 0
  && string(value.title) && optional(value.categories, cards => arrayOf(cards, trackerCard))
  && optional(value.episodes, object)

function validMoney(value) {
  if (!object(value)) return false
  if (value.encrypted !== undefined) {
    return value.schemaVersion === 1 && wrapper(value.password) && cipher(value.encrypted)
  }
  return value.schemaVersion === 1 && object(value.openingAmounts)
    && optional(value.paymentNotes, validPaymentNotes)
    && optional(value.moneyNotes, validMoneyNotes)
    && optional(value.hiddenHistoryBackfill, keys => arrayOf(keys, string))
    && optional(value.historyBackfillDisabled, flag => typeof flag === 'boolean')
    && arrayOf(value.transactions, item => object(item) && string(item.id)
      && safeDate(item.date) && string(item.time) && ['in', 'out', 'internal'].includes(item.direction)
      && Number.isSafeInteger(item.amountPaise) && item.amountPaise > 0)
    && ['categories', 'paymentMethods', 'people', 'loans', 'loanRepayments', 'auditEvents', 'calculatorHistory']
      .every(key => optional(value[key], list => arrayOf(list, object)))
}

function validDay(value) {
  if (string(value)) return true // Very early backups stored the note under the date itself.
  return object(value) && Object.keys(value).some(key =>
    ['habits', 'customHabits', 'notes', 'note', 'studyTargets', 'homeTasks', 'studySessions', 'isLocked', 'protectedNote', ...Object.values(checklistCheckFields)].includes(key))
    && optional(value.habits, object)
    && optional(value.notes, string)
    && optional(value.note, string)
    && optional(value.protectedNote, cipher)
    && optional(value.isLocked, item => typeof item === 'boolean')
    && Object.values(checklistCheckFields).every(key => optional(value[key], uniqueIds))
    && ['customHabits', 'studyTargets', 'homeTasks', 'studySessions']
      .every(key => optional(value[key], list => arrayOf(list, object)))
}

function validateData(data, legacy) {
  if (!object(data)) throw new Error('Choose a Daily Tracker backup.')
  let known = 0
  for (const [key, value] of Object.entries(data)) {
    if (!safeKey(key)) throw new Error('The backup contains an invalid field.')
    let valid
    if (key === 'notesVault') valid = object(value) && wrapper(value.password) && wrapper(value.recovery)
    else if (key === 'countdown') valid = value === null || (object(value) && optional(value.title, string)
      && optional(value.date ?? value.targetDate, day => day === '' || safeDate(day)))
    else if (key === 'episodeTrackerSections') valid = arrayOf(value, trackerSection)
      && new Set(value.map(section => section.id)).size === value.length
    else if (key === 'quotes' || key === 'fixedHabitsList') valid = arrayOf(value, string)
    else if (key === 'fixedChecklistPlans') valid = validChecklistPlans(value)
    else if (key === 'rememberItems') valid = arrayOf(value, item =>
      object(item) && string(item.id) && item.id.trim() && string(item.text) && item.text.trim())
      && new Set(value.map(item => item.id)).size === value.length
    else if (lists.has(key)) valid = arrayOf(value, object)
    else if (records.has(key)) valid = object(value) || (key === 'goals' && Array.isArray(value))
    else if (strings.has(key)) valid = string(value)
    else if (key === 'pfls') valid = validMoney(value)
    else if (key === 'events') valid = Array.isArray(value)
    else if (legacyDate.test(key)) valid = safeDate(key) && validDay(value) && (!value.protectedNote || Boolean(data.notesVault))
    else continue
    if (!valid) throw new Error('The backup contains invalid data for ' + key + '.')
    known++
  }
  if (legacy && !known) throw new Error('This file does not contain any Daily Tracker records.')
  return data
}

function validateClocks(clocks) {
  const ids = new Set()
  if (!object(clocks) || !arrayOf(clocks.alarms, alarm => {
    if (!object(alarm) || !/^(?:[a-f0-9-]{36}|starter-\d+)$/.test(alarm.id) || ids.has(alarm.id)
      || !time.test(alarm.time) || !string(alarm.label) || alarm.label.length > 60
      || typeof alarm.enabled !== 'boolean' || !arrayOf(alarm.days, day => Number.isInteger(day) && day >= 0 && day <= 6)
      || !string(alarm.sound) || !optional(alarm.soundName, string)
      || (alarm.at !== null && !Number.isSafeInteger(alarm.at))) return false
    ids.add(alarm.id)
    return true
  })) throw new Error('The backup contains invalid alarm settings.')
  const soundIds = new Set()
  if (!arrayOf(clocks.sounds, sound => {
    if (!object(sound) || !/^[a-f0-9-]{36}$/.test(sound.id) || soundIds.has(sound.id)
      || !string(sound.type) || !string(sound.base64) || !sound.base64.length
      || sound.base64.length > 13_981_016 || sound.base64.length % 4
      || !/^[a-z0-9+/]+={0,2}$/i.test(sound.base64)) return false
    soundIds.add(sound.id)
    return true
  })) throw new Error('The backup contains an invalid alarm sound.')
  return clocks
}

export function makeBackup(data, clocks, now = new Date()) {
  return { format, version, createdAt: now.toISOString(), data, clocks }
}

export function readBackup(text) {
  let parsed
  try { parsed = JSON.parse(text) } catch { throw new Error('The backup is not valid JSON.') }
  if (parsed?.format !== format) return { data: validateData(parsed, true), clocks: null }
  if (parsed.version !== version) throw new Error('This backup requires a newer version of Daily Tracker.')
  return {
    data: validateData(parsed.data, false),
    clocks: parsed.clocks === null || parsed.clocks === undefined ? null : validateClocks(parsed.clocks)
  }
}
