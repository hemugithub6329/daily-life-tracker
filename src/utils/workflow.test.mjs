import assert from 'node:assert/strict'
import test from 'node:test'
import storage from './fileStorage.js'
import { makeBackup, readBackup } from './backupFormat.mjs'
import { calculateCountdown, calculateStreak, dailyProgress, fixedHabitsForDay, formatDate } from './dateUtils.js'
import { splitSessionByDate } from './studyStopwatch.js'
import { writeNote } from '../features/notes/notesVault.js'

let saved
let failWrite = false
globalThis.window = { electronAPI: {
  readFile: async () => structuredClone(saved),
  writeFile: async value => {
    if (failWrite) return false
    saved = structuredClone(value)
    return true
  }
} }

test('independent feature edits preserve each other and a legacy note on the same date', async () => {
  const date = '2026-12-17'
  saved = { [date]: 'Imported legacy note' }
  await Promise.all([
    storage.saveHomeTasks(date, [{ text: 'Pick up groceries', completed: false }]),
    storage.saveQuotes(['A quote']),
    storage.saveStudyTargets(date, [{ text: 'Read chapter 4', completed: true }]),
    storage.saveFixedHabitsForDay(date, ['Walk'], { Walk: true }),
    storage.saveCountdown(null)
  ])
  assert.equal(saved[date].notes, 'Imported legacy note')
  assert.equal(saved[date].homeTasks.length, 1)
  assert.equal(saved[date].studyTargets.length, 1)
  assert.deepEqual(saved[date].habits, { Walk: true })
  assert.deepEqual(saved.fixedHabitsList, ['Walk'])
  assert.deepEqual(saved.quotes, ['A quote'])
  assert.equal(saved.countdown, null)
  await Promise.all([writeNote(date, 'Updated note'), storage.saveCustomHabits(date, [{ status: 'completed' }])])
  assert.equal(saved[date].notes, 'Updated note')
  assert.equal(saved[date].customHabits.length, 1)
})

test('study sessions spanning midnight save together and can be retried safely', async () => {
  saved = {}
  const start = new Date(2026, 11, 17, 23, 59, 55)
  const end = new Date(2026, 11, 18, 0, 0, 5)
  const session = { id: 'stopwatch-1', startTime: start.toISOString(), endTime: end.toISOString(), duration: 10 }
  const segments = splitSessionByDate(session)
  assert.deepEqual(segments.map(item => [item.date, item.session.duration]), [
    ['2026-12-17', 5], ['2026-12-18', 5]
  ])
  failWrite = true
  try {
    assert.equal(await storage.addStudySessions(segments), false)
    assert.deepEqual(saved, {})
  } finally { failWrite = false }
  await Promise.all([storage.addStudySessions(segments), storage.addStudySessions(segments)])
  assert.equal(saved['2026-12-17'].studySessions.length, 1)
  assert.equal(saved['2026-12-18'].studySessions.length, 1)
})

test('daily progress includes completed study targets and a streak cannot skip a gap', () => {
  const today = new Date(2026, 11, 17)
  const day = { habits: { Walk: true }, studyTargets: [{ completed: true }, { completed: false }] }
  const plan = fixedHabitsForDay(day.habits, ['Walk', 'Read'], true)
  assert.deepEqual(plan, { Walk: true, Read: false })
  assert.equal(dailyProgress(day, plan), 50)
  const full = { habits: { Walk: true } }
  assert.equal(calculateStreak({ '2026-12-16': {}, '2026-12-15': full }, ['Walk'], today), 0)
  assert.equal(calculateStreak({ '2026-12-16': full, '2026-12-15': full }, ['Walk'], today), 2)
  assert.equal(calculateStreak({ [formatDate(today)]: full, '2026-12-16': full }, ['Walk'], today), 2)
})

test('countdowns use local calendar dates, and a cleared countdown round-trips through backup', () => {
  const now = new Date(2026, 11, 17, 23, 59, 59)
  assert.equal(calculateCountdown('2026-12-18', now).days, 1)
  assert.equal(calculateCountdown('2026-12-17', now).days, 0)
  assert.equal(calculateCountdown('2026-12-16', now).overdue, true)
  const data = { countdown: null, episodeTrackerSections: [{ id: 'custom', title: 'Reading', categories: [], episodes: {} }] }
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(data, null))).data, data)
  assert.throws(() => readBackup(JSON.stringify(makeBackup({
    episodeTrackerSections: [{ id: 'custom', title: 'Reading', categories: 'broken' }]
  }, null))), /episodeTrackerSections/)
})
