import assert from 'node:assert/strict'
import test from 'node:test'
import storage from './fileStorage.js'
import { makeBackup, readBackup } from './backupFormat.mjs'
import { calculateCountdown, calculateStreak, dailyProgress, fixedHabitsForDay, formatDate, getToday } from './dateUtils.js'
import { checklistStats, dailyChecklistForDate, reviseChecklistPlan } from './dailyChecklist.js'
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

test('fixed checklists repeat with independent daily completion and keep older custom records', async () => {
  const today = getToday()
  const tomorrow = formatDate(new Date(new Date(`${today}T12:00:00`).getTime() + 86400000))
  const yesterday = formatDate(new Date(new Date(`${today}T12:00:00`).getTime() - 86400000))
  const old = { id: 'old', text: 'Read chapter', completed: true }
  saved = { [yesterday]: { studyTargets: [old], notes: 'Old note' }, [today]: { studyTargets: [{ id: 'custom', text: 'Mock test', completed: false }], notes: 'Today note' } }
  const fixed = { id: 'read', text: 'Read newspaper', completed: false }
  const home = { id: 'clean', text: 'Clean room', completed: false }
  await Promise.all([
    storage.updateDailyChecklist(today, 'studyTargets', current => ({ ...current, fixed: [fixed] }), true),
    storage.updateDailyChecklist(today, 'homeTasks', current => ({ ...current, fixed: [home] }), true)
  ])
  await storage.updateDailyChecklist(today, 'studyTargets', current => ({ ...current, fixed: current.fixed.map(item => ({ ...item, completed: true })) }))
  assert.equal(checklistStats(await storage.getDailyChecklist(today, 'studyTargets')).percentage, 50)
  assert.deepEqual(await storage.getDailyChecklist(tomorrow, 'studyTargets'), { fixed: [fixed], custom: [] })
  assert.deepEqual(await storage.getDailyChecklist(tomorrow, 'homeTasks'), { fixed: [home], custom: [] })
  assert.deepEqual(await storage.getDailyChecklist(yesterday, 'studyTargets'), { fixed: [], custom: [old] })
  assert.equal(saved[today].notes, 'Today note')
  assert.equal(saved[yesterday].notes, 'Old note')
  assert.equal(dailyProgress(saved[today], { Walk: true }, [...(await storage.getDailyChecklist(today, 'studyTargets')).fixed, ...saved[today].studyTargets]), 67)
  await storage.updateDailyChecklist(today, 'studyTargets', current => ({ ...current, fixed: current.fixed.map(item => ({ ...item, completed: false })) }))
  assert.equal(checklistStats(await storage.getDailyChecklist(today, 'studyTargets')).completed, 0)
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(saved, null))).data, saved)
  await assert.rejects(storage.updateDailyChecklist(yesterday, 'studyTargets', current => ({ ...current, fixed: [fixed] }), true), /Open today/)
})

test('later fixed-list edits and deletions preserve previous dates and their progress', () => {
  const first = '2026-12-18'
  const next = '2026-12-19'
  const original = { id: 'revision', text: 'Revise polity' }
  const renamed = { ...original, text: 'Revise constitution' }
  const added = { id: 'paper', text: 'Read newspaper' }
  let plans = reviseChecklistPlan({}, 'studyTargets', first, [original])
  plans = reviseChecklistPlan(plans, 'studyTargets', next, [renamed, added])
  const data = { fixedChecklistPlans: plans, [first]: { completedFixedStudyTargets: [original.id] } }
  assert.deepEqual(dailyChecklistForDate(data, first, 'studyTargets').fixed, [{ ...original, completed: true }])
  assert.deepEqual(dailyChecklistForDate(data, next, 'studyTargets').fixed, [{ ...renamed, completed: false }, { ...added, completed: false }])
  data.fixedChecklistPlans = reviseChecklistPlan(plans, 'studyTargets', next, [])
  assert.equal(checklistStats(dailyChecklistForDate(data, first, 'studyTargets')).percentage, 100)
  assert.equal(checklistStats(dailyChecklistForDate(data, next, 'studyTargets')).total, 0)
  assert.throws(() => readBackup(JSON.stringify({ fixedChecklistPlans: { studyTargets: [{ date: first, items: [original, original] }] } })), /fixedChecklistPlans/)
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
