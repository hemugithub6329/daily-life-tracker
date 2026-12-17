import { useState, useEffect, useRef } from 'react'
import storage from '../utils/fileStorage.js'
import { formatDisplayDate, fixedHabitsForDay, getToday, habitStats } from '../utils/dateUtils.js'
import { emit, EVENTS } from '../utils/events.js'
import ProgressBar from './ProgressBar.jsx'

function HabitTracker({ fixedHabits, selectedDate, onFixedHabitsChange }) {
  // habitsStatus is object {habitName: boolean}
  const [habitsStatus, setHabitsStatus] = useState({})
  const [customHabits, setCustomHabits] = useState([])
  const [newHabitText, setNewHabitText] = useState('')
  const [editingHabit, setEditingHabit] = useState(null)
  const [editText, setEditText] = useState('')
  
  // Fixed habits management
  const [newFixedHabitText, setNewFixedHabitText] = useState('')
  const [editingFixedHabit, setEditingFixedHabit] = useState(null)
  const [editFixedText, setEditFixedText] = useState('')
  const [showFixedHabitManager, setShowFixedHabitManager] = useState(false)

  const [isLoading, setIsLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const savingRef = useRef(false)
  const currentDate = useRef(selectedDate)
  currentDate.current = selectedDate
  const today = selectedDate === getToday()

  useEffect(() => {
    let active = true
    setIsLoading(true)
    setEditingHabit(null)
    setEditingFixedHabit(null)
    setShowFixedHabitManager(false)
    setError('')
    storage.getAll().then(data => {
      if (!active) return
      const day = data[selectedDate] || {}
      setHabitsStatus(fixedHabitsForDay(day.habits, data.fixedHabitsList ?? fixedHabits, today))
      setCustomHabits(day.customHabits || [])
    }).catch(() => {
      if (active) setError('Could not load the habits for this date.')
    }).finally(() => {
      if (active) setIsLoading(false)
    })
    return () => { active = false }
  }, [selectedDate, today])

  async function save(operations, commit, makeEvent) {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      if (await operations() !== true) throw new Error('Habit save failed')
      if (currentDate.current === selectedDate) commit?.()
      emit(EVENTS.HABITS_UPDATED, { date: selectedDate, ...makeEvent })
    } catch {
      if (currentDate.current === selectedDate) setError('Could not save the habit change. Try again.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function saveStatuses(updated, template, done) {
    const useGlobalTemplate = today && template
    return save(() => useGlobalTemplate ? storage.saveFixedHabitsForDay(selectedDate, template, updated)
      : storage.saveHabits(selectedDate, updated), () => {
        setHabitsStatus(updated)
        if (useGlobalTemplate) onFixedHabitsChange?.(template)
        done?.()
      }, { habits: updated, customHabits })
  }

  function saveCustom(updated, done) {
    return save(() => storage.saveCustomHabits(selectedDate, updated), () => {
      setCustomHabits(updated)
      done?.()
    }, { habits: habitsStatus, customHabits: updated })
  }

  const handleToggleHabit = habitName => saveStatuses({ ...habitsStatus, [habitName]: !habitsStatus[habitName] })

  const handleAddCustomHabit = () => {
    const text = newHabitText.trim()
    if (text) return saveCustom([...customHabits, { text, status: 'none' }], () => setNewHabitText(''))
  }

  const handleToggleCustomHabit = index => {
    const status = { completed: 'wrong', wrong: 'none' }[customHabits[index].status] || 'completed'
    return saveCustom(customHabits.map((habit, position) => position === index ? { ...habit, status } : habit))
  }

  const handleRemoveCustomHabit = index => saveCustom(customHabits.filter((_, position) => position !== index))

  const handleStartEdit = index => {
    setEditingHabit(index)
    setEditText(customHabits[index].text)
  }

  const handleSaveEdit = () => {
    const text = editText.trim()
    if (!text) return
    return saveCustom(customHabits.map((habit, index) => index === editingHabit ? { ...habit, text } : habit), () => {
      setEditingHabit(null)
      setEditText('')
    })
  }

  const validFixedName = name => {
    if (!name) return false
    if (!Object.hasOwn(habitsStatus, name) && (!today || !fixedHabits.includes(name))) return true
    setError('A fixed habit with that name already exists.')
    return false
  }

  const handleAddFixedHabit = () => {
    const name = newFixedHabitText.trim()
    if (!validFixedName(name)) return
    return saveStatuses({ ...habitsStatus, [name]: false }, [...fixedHabits, name], () => setNewFixedHabitText(''))
  }

  const handleStartEditFixedHabit = habitName => {
    setEditingFixedHabit(habitName)
    setEditFixedText(habitName)
  }

  const handleSaveFixedHabitEdit = () => {
    const oldName = editingFixedHabit
    const name = editFixedText.trim()
    if (name === oldName) { setEditingFixedHabit(null); return }
    if (!validFixedName(name)) return
    const updated = Object.fromEntries(Object.entries(habitsStatus).map(([habit, completed]) => [habit === oldName ? name : habit, completed]))
    return saveStatuses(updated, fixedHabits.map(habit => habit === oldName ? name : habit), () => {
      setEditingFixedHabit(null)
      setEditFixedText('')
    })
  }

  const handleRemoveFixedHabit = habitName => {
    if (!confirm('Delete "' + habitName + '"?')) return
    const { [habitName]: removed, ...updated } = habitsStatus
    return saveStatuses(updated, fixedHabits.filter(habit => habit !== habitName))
  }

  const { completed: completedCount, total: totalCount, percentage } = habitStats(habitsStatus, customHabits)

  return (
    <fieldset disabled={isLoading || saving} className="min-w-0 bg-white border-2 border-blue-200 rounded-2xl p-3 sm:p-6 h-full flex flex-col shadow-xl hover:shadow-2xl transition-all">
      <div className="flex items-center justify-between mb-2 sm:mb-4">
        <h2 className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
          <span className="text-xl sm:text-2xl">✅</span>
          Habit Tracker
        </h2>
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-rose-700">{error}</p>}

      <p className="text-xs sm:text-sm text-slate-600 mb-2 sm:mb-3 font-medium">{formatDisplayDate(new Date(selectedDate))}</p>

      {/* Progress Bar - Enhanced */}
      <div className="mb-3 sm:mb-4 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl p-3 sm:p-4 border-2 border-blue-200 shadow-inner">
        <div className="flex items-center justify-between mb-2 sm:mb-3">
          <h3 className="text-xs sm:text-sm font-semibold text-slate-700">Progress for this day</h3>
          <span className="text-xs sm:text-sm font-bold text-blue-600">{completedCount}/{totalCount}</span>
        </div>
        <div className="w-full h-2 sm:h-3 bg-white rounded-full overflow-hidden border-2 border-blue-200 shadow-inner">
          <div 
            className="h-full bg-gradient-to-r from-blue-400 to-blue-600 transition-all duration-700 shadow-lg"
            style={{ width: `${percentage}%` }}
          ></div>
        </div>
        <div className="text-right mt-1 sm:mt-2">
          <span className="text-xs font-bold text-blue-600">{percentage}% Complete</span>
        </div>
      </div>

      <div className="flex-grow overflow-y-auto scrollbar-thin space-y-2 sm:space-y-3 max-h-[40vh] sm:max-h-none">
        {/* Fixed Habits */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-medium text-slate-600">Fixed Habits</h3>
            <button
              onClick={() => setShowFixedHabitManager(!showFixedHabitManager)}
              className="text-xs text-blue-600 hover:text-blue-800"
            >
              {showFixedHabitManager ? 'Done' : 'Manage'}
            </button>
          </div>

          {/* Add Fixed Habit */}
          {showFixedHabitManager && (
            <div className="flex gap-2 p-2 sm:p-3 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl border-2 border-blue-200 shadow-md">
              <input
                type="text"
                placeholder="Add fixed habit..."
                value={newFixedHabitText}
                onChange={(e) => setNewFixedHabitText(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleAddFixedHabit()}
                className="flex-1 px-2 sm:px-3 py-2 border-2 border-blue-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm"
              />
              <button onClick={handleAddFixedHabit} className="px-3 sm:px-4 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-semibold rounded-xl hover:from-blue-600 hover:to-indigo-600 transition-all shadow-lg hover:shadow-xl text-xs sm:text-sm">
                Add
              </button>
            </div>
          )}

          {Object.entries(habitsStatus).map(([habitName, completed]) => (
            <div
              key={habitName}
              className={`group flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-xl border-2 transition-all shadow-sm hover:shadow-md ${
                completed
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-white border-blue-200 hover:border-blue-400'
              }`}
            >
              <button
                onClick={() => handleToggleHabit(habitName)}
                aria-pressed={completed}
                aria-label={(completed ? 'Mark incomplete: ' : 'Complete: ') + habitName}
                className={`flex-shrink-0 w-8 h-8 sm:w-6 sm:h-6 rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 shadow-sm ${
                  completed
                    ? 'bg-emerald-500 border-emerald-500 shadow-md'
                    : 'border-blue-400 hover:border-blue-500 hover:bg-blue-50'
                }`}
              >
                {completed && (
                  <svg className="w-5 h-5 sm:w-4 sm:h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </button>

              {editingFixedHabit === habitName ? (
                <>
                  <input
                    type="text"
                    value={editFixedText}
                    onChange={(e) => setEditFixedText(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSaveFixedHabitEdit()}
                    className="flex-1 px-2 py-1 border-2 border-blue-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm"
                    autoFocus
                  />
                  <button onClick={handleSaveFixedHabitEdit} aria-label="Save habit name" className="p-2 sm:p-1.5 hover:bg-blue-100 rounded-xl text-blue-600 transition-colors active:scale-95">
                    <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </button>
                  <button onClick={() => setEditingFixedHabit(null)} aria-label="Cancel habit edit" className="p-2 sm:p-1.5 hover:bg-red-100 rounded-xl text-red-600 transition-colors active:scale-95">
                    <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </>
              ) : (
                <>
                  <span className={`flex-1 text-xs sm:text-sm font-medium ${
                    completed
                      ? 'text-slate-500 line-through'
                      : 'text-slate-700'
                  }`}>
                    {habitName}
                  </span>
                  {showFixedHabitManager && (
                    <div className="flex gap-1 flex-shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => handleStartEditFixedHabit(habitName)}
                        aria-label={'Edit: ' + habitName}
                        className="p-2 sm:p-1.5 hover:bg-blue-100 rounded-xl text-blue-600 transition-colors active:scale-95"
                      >
                        <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleRemoveFixedHabit(habitName)}
                        aria-label={'Remove: ' + habitName}
                        className="p-2 sm:p-1.5 hover:bg-red-100 rounded-xl text-red-600 transition-colors active:scale-95"
                      >
                        <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        {/* Custom Habits */}
        <div className="space-y-2">
          <h3 className="text-xs sm:text-sm font-semibold text-slate-600">Custom Habits</h3>

          <div className="flex gap-2 p-2 sm:p-3 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl border-2 border-blue-200 shadow-md">
            <input
              type="text"
              placeholder="Add custom habit..."
              value={newHabitText}
              onChange={(e) => setNewHabitText(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleAddCustomHabit()}
              className="flex-1 px-2 sm:px-3 py-2 border-2 border-blue-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm"
            />
            <button onClick={handleAddCustomHabit} className="px-3 sm:px-4 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-semibold rounded-xl hover:from-blue-600 hover:to-indigo-600 transition-all shadow-lg hover:shadow-xl text-xs sm:text-sm">
              Add
            </button>
          </div>

          {customHabits.map((habit, index) => (
            <div key={index} className={`group flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-xl border-2 transition-all shadow-sm hover:shadow-md ${
              habit.status === 'completed'
                ? 'bg-emerald-50 border-emerald-300'
                : habit.status === 'wrong'
                  ? 'bg-red-50 border-red-300'
                  : 'bg-white border-blue-200 hover:border-blue-400'
            }`}>
              {editingHabit === index ? (
                <>
                  <input
                    type="text"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSaveEdit()}
                    className="flex-1 px-2 py-1 border-2 border-blue-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm"
                    autoFocus
                  />
                  <button onClick={handleSaveEdit} aria-label="Save custom habit" className="p-2 sm:p-1.5 hover:bg-blue-100 rounded-xl text-blue-600 transition-colors active:scale-95">
                    <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </button>
                  <button
                    onClick={() => setEditingHabit(null)}
                    aria-label="Cancel custom habit edit"
                    className="p-2 sm:p-1.5 hover:bg-red-100 rounded-xl text-red-600 transition-colors active:scale-95"
                  >
                    <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </>
              ) : (
                <>
                  {/* 3-state checkbox button */}
                  <button
                    onClick={() => handleToggleCustomHabit(index)}
                    aria-label={habit.text + ': ' + (habit.status === 'wrong' ? 'incorrect' : habit.status === 'completed' ? 'complete' : 'incomplete') + '. Change status'}
                    className={`flex-shrink-0 w-8 h-8 sm:w-6 sm:h-6 rounded-xl border-2 flex items-center justify-center transition-all active:scale-95 shadow-sm ${
                      !habit.status || habit.status === 'none'
                        ? 'border-blue-400 hover:border-blue-500 hover:bg-blue-50'
                        : habit.status === 'completed'
                          ? 'bg-emerald-500 border-emerald-500 shadow-md'
                          : 'bg-red-500 border-red-500 shadow-md'
                    }`}
                  >
                    {habit.status === 'completed' && (
                      <svg className="w-5 h-5 sm:w-4 sm:h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                    {habit.status === 'wrong' && (
                      <svg className="w-5 h-5 sm:w-4 sm:h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    )}
                  </button>
                  <span className={`flex-1 text-xs sm:text-sm font-medium ${
                    habit.status === 'completed'
                      ? 'text-slate-500 line-through'
                      : habit.status === 'wrong'
                        ? 'text-red-600'
                        : 'text-slate-700'
                  }`}>
                    {habit.text}
                  </span>
                  <div className="flex gap-1 flex-shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => handleStartEdit(index)}
                      aria-label={'Edit: ' + habit.text}
                      className="p-2 sm:p-1.5 hover:bg-blue-100 rounded-xl text-blue-600 transition-colors active:scale-95"
                    >
                      <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button
                      onClick={() => handleRemoveCustomHabit(index)}
                      aria-label={'Remove: ' + habit.text}
                      className="p-2 sm:p-1.5 hover:bg-red-100 rounded-xl text-red-600 transition-colors active:scale-95"
                    >
                      <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </fieldset>
  )
}

export default HabitTracker
