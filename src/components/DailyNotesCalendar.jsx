import ModalDialog from './ModalDialog.jsx'
import { useState, useEffect, useMemo } from 'react'
import storage from '../utils/fileStorage.js'
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  addDays,
  subMonths,
  addMonths,
  isSameMonth,
  isSameDay
} from 'date-fns'
import { fixedHabitsForDay, formatDate, getToday, habitStats } from '../utils/dateUtils.js'
import { checklistStats, dailyChecklistForDate } from '../utils/dailyChecklist.js'
import { emit, on, NOTES_UPDATED, EVENTS } from '../utils/events.js'
import NoteSecurityDialog from '../features/notes/NoteSecurityDialog.jsx'
import { readNoteRecord, readNoteSecurity } from '../features/notes/notesVault.js'
import DayActionModal from './DayActionModal.jsx'
import { useAppBackHandler } from '../utils/backNavigation.js'

const progressShades = [
  'bg-emerald-100', 'bg-emerald-200', 'bg-emerald-300', 'bg-emerald-400', 'bg-emerald-500'
]

function DailyNotesCalendar({ fixedHabits, selectedDate, onClose, onDayClick, onMoveToDay }) {
  const [currentMonth, setCurrentMonth] = useState(() => new Date(`${selectedDate}T00:00:00`))
  const [records, setRecords] = useState({})
  const [error, setError] = useState('')
  const [viewMode, setViewMode] = useState('habits')
  const [showDayActionModal, setShowDayActionModal] = useState(false)
  const [selectedDayForAction, setSelectedDayForAction] = useState(null)
  
  // Master password state
  const [showChangePassword, setShowChangePassword] = useState(false)
  const security = readNoteSecurity(records)

  const handleBack = () => {
    if (showChangePassword) setShowChangePassword(false)
    else if (showDayActionModal) {
      setShowDayActionModal(false)
      setSelectedDayForAction(null)
    } else onClose()
    return true
  }
  useAppBackHandler(handleBack, true, 10)

  useEffect(() => {
    let active = true
    let revision = 0
    async function refresh() {
      const request = ++revision
      try {
        const data = await storage.getAll()
        if (active && request === revision) {
          setRecords(data)
          setError('')
        }
      } catch {
        if (active && request === revision) setError('Could not load saved calendar records.')
      }
    }
    void refresh()
    const events = [NOTES_UPDATED, EVENTS.HABITS_UPDATED, EVENTS.STUDY_TARGETS_UPDATED, EVENTS.MASTER_PASSWORD_UPDATED]
    const subscriptions = events.map(event => on(event, refresh))
    window.addEventListener('state-restored', refresh)
    return () => {
      active = false
      subscriptions.forEach(unsubscribe => unsubscribe())
      window.removeEventListener('state-restored', refresh)
    }
  }, [])

  const calendarDays = useMemo(() => {
    const first = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 })
    const last = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 })
    const days = []
    for (let day = first; day <= last; day = addDays(day, 1)) days.push(day)
    return days
  }, [currentMonth])

  const noteList = useMemo(() => Object.keys(records)
    .filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort((a, b) => b.localeCompare(a))
    .flatMap(date => {
      const note = readNoteRecord(records, date)
      if (!note.encrypted && !note.text.trim()) return []
      return [{
        date, isLocked: note.locked,
        preview: note.locked ? 'Locked note' : note.text.length > 60 ? note.text.slice(0, 60) + '?' : note.text
      }]
    }), [records])

  const notesByDate = useMemo(() => new Map(noteList.map(note => [note.date, note])), [noteList])
  const hasNote = day => notesByDate.has(formatDate(day))
  const isNoteLocked = day => notesByDate.get(formatDate(day))?.isLocked

  const getDayHabitStats = day => {
    const date = formatDate(day)
    const record = records[date]
    const habits = date === getToday() ? fixedHabitsForDay(record?.habits, fixedHabits, true) : record?.habits
    return habitStats(habits, record?.customHabits)
  }

  const getDayStudyTargetStats = day => {
    return checklistStats(dailyChecklistForDate(records, formatDate(day), 'studyTargets'))
  }

  const handlePrevMonth = () => {
    setCurrentMonth(prev => subMonths(prev, 1))
  }

  const handleNextMonth = () => {
    setCurrentMonth(prev => addMonths(prev, 1))
  }

  const handleDayClick = (day) => {
    setSelectedDayForAction(formatDate(day))
    setShowDayActionModal(true)
  }

  const handleMoveToDay = (date) => {
    if (onMoveToDay) {
      onMoveToDay(date)
    }
  }

  const handleOpenNotes = (date) => {
    if (onDayClick) {
      onDayClick(date)
    }
  }

  const handleNoteClick = (dateKey) => {
    onDayClick(dateKey)
  }
  


  return (
    <ModalDialog open onClose={onClose} labelledBy="calendar-dialog-title" dismissOnBackdrop className="items-center justify-center !p-0 sm:!p-2 safe-area-top safe-area-bottom open:flex">
      <div className="bg-white rounded-none sm:rounded-xl shadow-2xl w-full h-dvh md:h-auto md:max-h-[90vh] md:max-w-6xl modal-enter border border-blue-200 flex flex-col sm:my-2 md:my-8">
        {/* Header - Fixed */}
        <div className="flex-shrink-0 p-4 sm:p-6 border-b bg-gradient-to-r from-blue-500 to-indigo-500 sm:rounded-t-xl flex items-center justify-between">
          <h2 id="calendar-dialog-title" className="text-2xl font-bold text-white flex items-center gap-3">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            Calendar
          </h2>
          <div className="flex items-center gap-3">
            {/* Master password settings button */}
                        {security?.configured && <button type="button" onClick={() => setShowChangePassword(true)}
              className="min-h-11 rounded-lg bg-white/15 px-3 text-xs font-semibold text-white">Notes password</button>}
            <button 
              onClick={onClose}
              aria-label="Close calendar"
              className="text-white/80 hover:text-white text-3xl font-bold flex-shrink-0"
            >
              ×
            </button>
          </div>
        </div>

        {/* Content - Scrollable */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6">
          {error && <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p>}
          {/* View Toggle - Always Visible */}
          <div className="flex gap-2 mb-6 flex-wrap md:flex-nowrap">
            {[
              { id: 'habits', label: 'Habit Tracker' },
              { id: 'studyTargets', label: 'Study Targets' },
              { id: 'notes', label: `Notes (${noteList.length})` }
            ].map(view => (
              <button
                key={view.id}
                onClick={() => setViewMode(view.id)}
                aria-pressed={viewMode === view.id}
                className={`flex-1 min-w-[100px] py-2 px-3 rounded-lg font-medium transition-all text-sm md:text-base ${
                  viewMode === view.id
                    ? 'bg-blue-500 text-white shadow-md'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {view.label}
              </button>
            ))}
          </div>

          <button type="button" onClick={() => handleOpenNotes(formatDate(new Date()))}
            className="mb-3 min-h-11 rounded-lg bg-indigo-50 px-3 text-sm font-semibold text-indigo-800 hover:bg-indigo-100">
            Open today's note
          </button>

          {viewMode !== 'notes' ? (
            <>
              {/* Month Navigation */}
              <div className="flex items-center justify-between gap-4 mb-6">
                <button 
                  onClick={handlePrevMonth} aria-label="Previous month"
                  className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-600 hover:text-slate-800"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <span className="text-lg font-semibold text-slate-800 min-w-[150px] text-center">
                  {format(currentMonth, 'MMMM yyyy')}
                </span>
                <button 
                  onClick={handleNextMonth} aria-label="Next month"
                  className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-600 hover:text-slate-800"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-2 mb-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                  <div key={day} className="text-center text-xs font-semibold text-slate-500 py-2">
                    {day}
                  </div>
                ))}
              </div>

              {/* Calendar Grid with Notes + Habits - MOBILE OPTIMIZED */}
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {calendarDays.map((day, index) => {
                  const isCurrentMonth = isSameMonth(day, currentMonth)
                  const isToday = isSameDay(day, new Date())
                  const isSelectedDate = formatDate(day) === selectedDate
                  const dayHasNote = hasNote(day)
                  const dayIsLocked = isNoteLocked(day)
                  const habitStats = getDayHabitStats(day)
                  const targetStats = getDayStudyTargetStats(day)
                  const progressStats = viewMode === 'habits' ? habitStats : targetStats
                  const progressName = viewMode === 'habits' ? 'habits' : 'study targets'
                  const hasProgress = progressStats.completed > 0
                  const progressLabel = hasProgress ? `: ${progressStats.completed}/${progressStats.total} ${progressName}` : ''
                  const borderClass = isSelectedDate
                    ? 'border-violet-600'
                    : isToday
                      ? 'border-blue-500'
                      : hasProgress
                        ? 'border-emerald-300'
                        : dayHasNote
                          ? 'border-amber-300'
                        : isCurrentMonth
                          ? 'border-blue-200'
                          : 'border-slate-200'
                  const highlightClass = isToday
                    ? 'ring-2 ring-blue-500 ring-offset-1 shadow-md'
                    : isSelectedDate
                      ? 'ring-2 ring-violet-500 ring-offset-1 shadow-md'
                      : ''
                  
                  return (
                    <button
                      key={index}
                      onClick={() => handleDayClick(day)}
                      className={`
                        min-h-[70px] sm:min-h-[85px] rounded-lg border-2 flex flex-col items-center justify-between p-1.5 sm:p-2
                        transition-all hover:scale-105 relative overflow-hidden
                        ${isCurrentMonth ? 'bg-white hover:bg-slate-50' : 'bg-slate-50 text-slate-400'}
                        ${borderClass} ${highlightClass}
                      `}
                      title={`${format(day, 'MMM d')}${isToday ? ' • Today' : ''}${isSelectedDate ? ' • Viewing date' : ''}${progressLabel}${dayHasNote ? ' • Has note' : ''}`}
                      aria-label={`${format(day, 'MMMM d, yyyy')}${isToday ? ', today' : ''}${isSelectedDate ? ', selected date' : ''}${progressLabel}`}
                    >
                      {hasProgress && (
                        <div
                          aria-hidden="true"
                          className={`absolute bottom-0 left-0 right-0 motion-safe:transition-[height,background-color] ${
                            progressShades[Math.floor(progressStats.percentage / 25)]
                          }`}
                          style={{ height: `${Math.max(1, progressStats.percentage)}%` }}
                        ></div>
                      )}

                      {/* Top: Date number - Larger and clearer */}
                      <div className="flex items-center justify-between w-full relative z-10">
                        <span className="text-sm sm:text-base font-bold text-slate-800">
                          {format(day, 'd')}
                        </span>
                        {/* Note indicator - Prominent icon */}
                        {dayHasNote && (
                          <div aria-hidden="true" className={`w-5 h-5 rounded-full flex items-center justify-center shadow-sm ${dayIsLocked ? 'bg-red-500' : 'bg-amber-300'}`}>
                            {dayIsLocked ? (
                              <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                              </svg>
                            ) : (
                              <svg className="w-3 h-3 text-amber-950" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-center gap-0.5 mt-auto relative z-10">
                        {hasProgress && (
                          <>
                            <span className="text-[10px] sm:text-xs font-semibold text-slate-950">
                              {progressStats.completed}/{progressStats.total}
                            </span>
                            <span className="text-[9px] sm:text-[10px] font-medium text-slate-950">
                              {progressStats.percentage || '<1'}%
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Legend - Improved for mobile */}
              <div className="flex flex-wrap justify-center gap-3 text-xs sm:text-sm mt-6 pt-4 border-t border-slate-200">
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded border-2 border-blue-500 ring-1 ring-blue-500"></div>
                  <span className="text-slate-600">Today</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-3 h-3 rounded border-2 border-violet-600 ring-1 ring-violet-500"></div>
                  <span className="text-slate-600">Viewing date</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-amber-300"></div>
                  <span className="text-slate-600">Note</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-red-500"></div>
                  <span className="text-slate-600">Locked Note</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="h-3 w-7 rounded bg-gradient-to-r from-emerald-100 via-emerald-300 to-emerald-500"></div>
                  <span className="text-slate-600">Progress</span>
                </div>
              </div>
            </>
          ) : (
            /* List View */
            <div className="overflow-y-auto" style={{ maxHeight: 'calc(100vh - 300px)' }}>
              {noteList.length === 0 ? (
                <div className="text-center py-12 text-slate-500">
                  <p className="text-2xl mb-2">📝</p>
                  <p className="text-lg font-medium">No notes yet</p>
                  <p className="text-sm mt-1">Open the calendar and choose a day to add your first note.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {noteList.map((noteItem) => (
                    <button
                      key={noteItem.date}
                      onClick={() => handleNoteClick(noteItem.date)}
                      className="w-full text-left p-3 bg-gradient-to-r from-slate-50 to-white hover:from-blue-50 hover:to-blue-50 rounded-lg transition-all border border-slate-200 hover:border-blue-300 hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
                            {noteItem.date}
                          </span>
                          {noteItem.isLocked && (
                            <div className="w-5 h-5 rounded-full bg-red-500 flex items-center justify-center">
                              <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                              </svg>
                            </div>
                          )}
                        </div>
                        <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                      </div>
                      <p className="text-sm text-slate-700 mt-2 line-clamp-2">
                        {noteItem.preview}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer - Fixed at bottom */}
        <div className="flex-shrink-0 p-4 md:p-6 border-t bg-gradient-to-r from-blue-50 to-indigo-50 rounded-b-xl flex justify-center">
          <button 
            onClick={onClose}
            className="px-8 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-semibold rounded-lg hover:from-blue-600 hover:to-indigo-600 transition-all shadow-md hover:shadow-lg"
          >
            Done
          </button>
        </div>

        {/* Day Action Modal */}
        {showDayActionModal && selectedDayForAction && (
          <DayActionModal
            date={selectedDayForAction}
            onClose={() => {
              setShowDayActionModal(false)
              setSelectedDayForAction(null)
            }}
            onMoveToDay={handleMoveToDay}
            onOpenNotes={handleOpenNotes}
          />
        )}
        
        {showChangePassword && <NoteSecurityDialog initialMode="change" security={security}
          onClose={() => setShowChangePassword(false)} onFinish={() => {
            setShowChangePassword(false)
            emit(EVENTS.MASTER_PASSWORD_UPDATED)
          }} />}
      </div>
    </ModalDialog>
  )
}

export default DailyNotesCalendar
