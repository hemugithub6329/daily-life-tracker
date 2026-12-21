import { checklistCheckFields, dailyChecklistForDate, reviseChecklistPlan } from './dailyChecklist.js'
import { getToday } from './dateUtils.js'

// Using IndexedDB for better storage capacity and persistence
// Falls back to localStorage if IndexedDB is not available

const DB_NAME = 'DailyTrackerDB'
const DB_VERSION = 1
const STORE_NAME = 'appData'

const isElectron = () => {
  return window.electronAPI !== undefined
}

// Open IndexedDB connection
const openDB = () => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
    
    request.onupgradeneeded = (event) => {
      const db = event.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
  })
}

const fallbackKey = 'dailyTracker_data'
const pendingKey = 'dailyTracker_pendingData'
const readFallback = key => {
  const value = localStorage.getItem(key)
  return value ? JSON.parse(value) : null
}

async function withStore(mode, operation) {
  const db = await openDB()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode)
      const request = operation(transaction.objectStore(STORE_NAME))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error || new Error('Storage transaction interrupted.'))
    })
  } finally {
    db.close()
  }
}

const getAll = async () => {
  if (isElectron()) {
    const data = await window.electronAPI.readFile()
    if (data !== null) return data
  }
  const pending = readFallback(pendingKey)
  if (pending) return pending
  try {
    const record = await withStore('readonly', store => store.get('mainData'))
    return record?.data || readFallback(fallbackKey) || {}
  } catch (error) {
    const backup = readFallback(fallbackKey)
    if (backup) return backup
    throw error
  }
}

const writeAll = async (data) => {
  if (isElectron()) return await window.electronAPI.writeFile(data)
  const json = JSON.stringify(data)
  try {
    await withStore('readwrite', store => store.put({ id: 'mainData', data, timestamp: Date.now() }))
  } catch {
    localStorage.setItem(pendingKey, json)
    return true
  }
  localStorage.removeItem(pendingKey)
  try { localStorage.setItem(fallbackKey, json) } catch { localStorage.removeItem(fallbackKey) }
  return true
}

let pendingWrite = Promise.resolve()

function withWriteLock(operation) {
  const run = () => !isElectron() && globalThis.location?.protocol !== 'file:' && globalThis.navigator?.locks
    ? navigator.locks.request('daily-tracker-data', operation)
    : operation()
  const result = pendingWrite.then(run)
  pendingWrite = result.catch(() => {})
  return result
}

const updateData = change => withWriteLock(async () => {
  const data = await getAll()
  await change(data)
  return writeAll(data)
})

const replaceAll = (data) => withWriteLock(() => writeAll(data))

const dayRecord = (data, date) => {
  const saved = data[date]
  return typeof saved === 'string' ? { notes: saved } : { ...saved }
}

const saveDayFields = (date, fields) => updateData(data => {
  data[date] = { ...dayRecord(data, date), ...fields }
})

const saveField = (key, value) => updateData(data => { data[key] = value })

const getRememberItems = async () => (await getAll()).rememberItems ?? []

const updateRememberItems = (change) => withWriteLock(async () => {
  const data = await getAll()
  const rememberItems = change(data.rememberItems ?? [])
  if (await writeAll({ ...data, rememberItems }) !== true) {
    throw new Error('Could not save Things to Remember.')
  }
  return rememberItems
})

// Date-specific operations
const getDateData = async (date) => {
  const day = dayRecord(await getAll(), date)
  return {
    habits: day.habits || {},
    notes: day.notes ?? day.note ?? ''
  }
}

const saveDateData = (date, { habits, notes }) => {
  const fields = {}
  if (habits !== undefined) fields.habits = habits
  if (notes !== undefined) fields.notes = notes
  return saveDayFields(date, fields)
}

const saveFixedHabitsForDay = (date, list, habits) => updateData(data => {
  data.fixedHabitsList = list
  data[date] = { ...dayRecord(data, date), habits }
})

// Habits - returns object {habitName: boolean}
const getHabits = async (date) => {
  const data = await getAll()
  return data[date]?.habits || {}
}

const saveHabits = (date, habits) => saveDayFields(date, { habits })

// Custom habits - returns array [{text, completed}]
const getCustomHabits = async (date) => {
  const data = await getAll()
  return data[date]?.customHabits || []
}

const saveCustomHabits = (date, customHabits) => saveDayFields(date, { customHabits })

// All custom habits template
const getAllCustomHabits = async () => {
  const data = await getAll()
  return data.customHabits || []
}

const saveAllCustomHabits = habits => saveField('customHabits', habits)

// Fixed habits list
const getFixedHabitsList = async () => {
  const data = await getAll()
  return data.fixedHabitsList || null
}

const saveFixedHabitsList = list => saveField('fixedHabitsList', list)

// Notes
const getNotes = async (date) => {
  const day = dayRecord(await getAll(), date)
  return day.notes ?? day.note ?? ''
}

const getNotesMetadata = async (date) => {
  const data = await getAll()
  const isGloballyLocked = data.masterPasswordHash ? true : false
  return {
    notes: data[date]?.notes || '',
    isLocked: data[date]?.isLocked || false,
    isGloballyLocked: isGloballyLocked && (data[date]?.isLocked || false)
  }
}

const saveNotes = (date, notes) => saveDayFields(date, { notes })

// Master password functions
const getMasterPassword = async () => {
  const data = await getAll()
  return {
    hash: data.masterPasswordHash || '',
    hint: data.masterPasswordHint || '',
    recoveryPatternHash: data.masterPasswordRecoveryPatternHash || ''
  }
}

const setMasterPassword = (passwordHash, hint = '', recoveryPatternHash = '') => updateData(data => {
  data.masterPasswordHash = passwordHash
  data.masterPasswordHint = hint
  if (recoveryPatternHash) data.masterPasswordRecoveryPatternHash = recoveryPatternHash
})

const updateMasterPassword = (newPasswordHash, newHint = '', recoveryPatternHash) => updateData(data => {
  data.masterPasswordHash = newPasswordHash
  data.masterPasswordHint = newHint
  if (recoveryPatternHash !== undefined) data.masterPasswordRecoveryPatternHash = recoveryPatternHash
})

const setMasterPasswordRecoveryPattern = patternHash => saveField('masterPasswordRecoveryPatternHash', patternHash)

const deleteMasterPassword = () => updateData(data => {
  delete data.masterPasswordHash
  delete data.masterPasswordHint
  delete data.masterPasswordRecoveryPatternHash
  // Also unlock all notes
  Object.keys(data).forEach(key => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(key) && data[key] && typeof data[key] === 'object') {
      data[key].isLocked = false
    }
  })
})

const setNoteLocked = (date, isLocked) => withWriteLock(async () => {
  const data = await getAll()
  const day = dayRecord(data, date)
  
  // Only allow locking if note has content
  if (isLocked && !(day.notes ?? day.note ?? '').trim()) {
    return false // Cannot lock empty note
  }
  
  data[date] = { ...day, isLocked }
  return writeAll(data)
})

// Legacy functions - kept for backward compatibility
const setNotePassword = async (date, passwordHash, hint = '') => {
  // This now sets master password instead
  return await setMasterPassword(passwordHash, hint)
}

const removeNotePassword = async (date) => {
  // This now just unlocks the specific note
  return await setNoteLocked(date, false)
}

const getAllNotes = async () => {
  const data = await getAll()
  const notes = {}
  Object.keys(data).forEach(key => {
    if (data[key]?.notes) {
      notes[key] = data[key].notes
    }
  })
  return notes
}

// Quotes
const getQuotes = async () => {
  const data = await getAll()
  return data.quotes || []
}

const saveQuotes = quotes => saveField('quotes', quotes)

// Countdown - returns {title, targetDate}
const getCountdown = async () => {
  const data = await getAll()
  return data.countdown || { title: '', targetDate: '' }
}

const saveCountdown = countdown => saveField('countdown', countdown)

// Goals
const getGoals = async () => {
  const data = await getAll()
  return data.goals || []
}

const saveGoals = goals => saveField('goals', goals)

// Study Targets - returns array of targets for a specific date
const getStudyTargets = async (date) => {
  const data = await getAll()
  const dateData = data[date] || {}
  return dateData.studyTargets || []
}

const saveStudyTargets = (date, targets) => saveDayFields(date, { studyTargets: targets })

// Home Tasks - returns array of tasks for a specific date
const getHomeTasks = async (date) => {
  const data = await getAll()
  const dateData = data[date] || {}
  return dateData.homeTasks || []
}

const saveHomeTasks = (date, tasks) => saveDayFields(date, { homeTasks: tasks })

const getDailyChecklist = async (date, kind) => dailyChecklistForDate(await getAll(), date, kind)

const updateDailyChecklist = (date, kind, change, revisePlan = false) => withWriteLock(async () => {
  const data = await getAll()
  const next = change(dailyChecklistForDate(data, date, kind))
  if (revisePlan) {
    if (date !== getToday()) throw new Error('Open today to change repeating items.')
    data.fixedChecklistPlans = reviseChecklistPlan(data.fixedChecklistPlans, kind, date, next.fixed)
  }
  data[date] = {
    ...dayRecord(data, date),
    [kind]: next.custom,
    [checklistCheckFields[kind]]: next.fixed.filter(item => item.completed).map(item => item.id)
  }
  if (await writeAll(data) !== true) throw new Error('Could not save the change. Try again.')
  return dailyChecklistForDate(data, date, kind)
})

// Study Sessions - returns array of study sessions for a specific date
const getStudySessions = async (date) => {
  const data = await getAll()
  const dateData = data[date] || {}
  return dateData.studySessions || []
}

const saveStudySessions = (date, sessions) => saveDayFields(date, { studySessions: sessions })

const addStudySessions = segments => updateData(data => {
  for (const { date, session } of segments) {
    const day = dayRecord(data, date)
    const sessions = day.studySessions ?? []
    if (sessions.some(saved => saved.id === session.id)) continue
    data[date] = { ...day, studySessions: [...sessions, session] }
  }
})

// Misfits - returns {subject: {episodeNum: 'completed'|'wrong'|'none'}}
const getMisfitsEpisodes = async () => {
  const data = await getAll()
  return data.misfitsEpisodes || {}
}

const saveMisfitsEpisodes = episodes => saveField('misfitsEpisodes', episodes)

// Custom Misfits Subjects
const getCustomMisfitsSubjects = async () => {
  const data = await getAll()
  return data.customMisfitsSubjects || []
}

const saveCustomMisfitsSubjects = subjects => saveField('customMisfitsSubjects', subjects)

// PSIR Episodes
const getPSIREpisodes = async () => {
  const data = await getAll()
  return data.psirEpisodes || {}
}

const savePSIREpisodes = episodes => saveField('psirEpisodes', episodes)

const getCustomPSIRSeasons = async () => {
  const data = await getAll()
  return data.customPSIRSeasons || []
}

const saveCustomPSIRSeasons = seasons => saveField('customPSIRSeasons', seasons)

// PYQ Papers
const getPYQEpisodes = async () => {
  const data = await getAll()
  return data.pyqEpisodes || {}
}

const savePYQEpisodes = episodes => saveField('pyqEpisodes', episodes)

const getCustomPYQYears = async () => {
  const data = await getAll()
  return data.customPYQYears || []
}

const saveCustomPYQYears = years => saveField('customPYQYears', years)

// Mock Tests
const getMockEpisodes = async () => {
  const data = await getAll()
  return data.mockEpisodes || {}
}

const saveMockEpisodes = episodes => saveField('mockEpisodes', episodes)

const getCustomMockTests = async () => {
  const data = await getAll()
  return data.customMockTests || []
}

const saveCustomMockTests = tests => saveField('customMockTests', tests)

const exportData = async (data) => {
  const jsonString = JSON.stringify(data, null, 2)
  
  if (isElectron()) {
    return await window.electronAPI.exportData(data)
  }
  
  const blob = new Blob([jsonString], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'daily-tracker-backup.json'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { success: true, data: jsonString }
}

// Keep one recovery copy outside the dashboard record so a restore cannot overwrite it.
export async function recoveryBackup(backup) {
  if (backup !== undefined) {
    await withStore('readwrite', store => store.put({ id: 'recoveryBackup', backup }))
    return
  }
  return (await withStore('readonly', store => store.get('recoveryBackup')))?.backup
}

export const storage = {
  // Core operations
  getAll,
  updateData,
  replaceAll,
  getRememberItems,
  updateRememberItems,
  
  // Date-specific operations
  getDateData,
  saveDateData,
  
  // Habits
  getHabits,
  saveHabits,
  
  // Custom habits
  getCustomHabits,
  saveCustomHabits,
  getAllCustomHabits,
  saveAllCustomHabits,
  
  // Fixed habits list
  getFixedHabitsList,
  saveFixedHabitsList,
  saveFixedHabitsForDay,
  
  // Notes
  getNotes,
  getNotesMetadata,
  saveNotes,
  setNoteLocked,
  setNotePassword,
  removeNotePassword,
  getAllNotes,
  
  // Master password
  getMasterPassword,
  setMasterPassword,
  updateMasterPassword,
  setMasterPasswordRecoveryPattern,
  deleteMasterPassword,
  
  // Quotes
  getQuotes,
  saveQuotes,
  
  // Countdown
  getCountdown,
  saveCountdown,
  
  // Goals
  getGoals,
  saveGoals,
  
  // Study Targets
  getStudyTargets,
  saveStudyTargets,
  
  // Home Tasks
  getHomeTasks,
  saveHomeTasks,
  getDailyChecklist,
  updateDailyChecklist,

  // Study Sessions
  getStudySessions,
  saveStudySessions,
  addStudySessions,
  
  // Misfits
  getMisfitsEpisodes,
  saveMisfitsEpisodes,
  getCustomMisfitsSubjects,
  saveCustomMisfitsSubjects,
  
  // PSIR
  getPSIREpisodes,
  savePSIREpisodes,
  getCustomPSIRSeasons,
  saveCustomPSIRSeasons,
  
  // PYQ
  getPYQEpisodes,
  savePYQEpisodes,
  getCustomPYQYears,
  saveCustomPYQYears,
  
  // Mock Tests
  getMockEpisodes,
  saveMockEpisodes,
  getCustomMockTests,
  saveCustomMockTests,
  
  exportData
}

export default storage
