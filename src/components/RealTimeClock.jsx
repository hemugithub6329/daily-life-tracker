import { useState, useEffect, useRef } from 'react'
import storage from '../utils/fileStorage.js'
import { savedDesktopStopwatch, splitSessionByDate, storeDesktopStopwatch } from '../utils/studyStopwatch.js'
import { getToday } from '../utils/dateUtils.js'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { emit, EVENTS, on } from '../utils/events.js'

const StudyStopwatch = registerPlugin('StudyStopwatch')

const getDateRange = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number)
  const start = new Date(year, month - 1, day)
  const end = new Date(year, month - 1, day + 1)
  return { start: start.getTime(), end: end.getTime() }
}

function RealTimeClock({ selectedDate, quote = '', onQuoteSave }) {
  const [time, setTime] = useState(new Date())
  const [stopwatchStartedAt, setStopwatchStartedAt] = useState(() => Capacitor.isNativePlatform()
    ? null : savedDesktopStopwatch().startedAt || null)
  const [elapsedTime, setElapsedTime] = useState(0)
  const isRunning = Boolean(stopwatchStartedAt)
  const [stopwatchError, setStopwatchError] = useState('')
  const [pendingSession, setPendingSession] = useState(() => Capacitor.isNativePlatform() ? null : savedDesktopStopwatch().session || null)
  const [busy, setBusy] = useState(false)
  const operating = useRef(false)
  const [selectedDayStudyTime, setSelectedDayStudyTime] = useState(0)
  const [sessions, setSessions] = useState([])
  const [isEditingQuote, setIsEditingQuote] = useState(false)
  const [quoteDraft, setQuoteDraft] = useState(quote)
  const [quoteError, setQuoteError] = useState('')
  const handledSessionIds = useRef(new Set())
  const selectedDateRef = useRef(selectedDate)
  selectedDateRef.current = selectedDate

  useEffect(() => {
    if (!isEditingQuote) setQuoteDraft(quote)
  }, [isEditingQuote, quote])

  const saveTimeQuote = async (event) => {
    event.preventDefault()
    const updatedQuote = quoteDraft.trim()
    if (!updatedQuote) {
      setQuoteError('Enter a reminder before saving.')
      return
    }

    try {
      await onQuoteSave(updatedQuote)
      setQuoteError('')
      setIsEditingQuote(false)
    } catch (error) {
      console.error('Could not save the time reminder:', error)
      setQuoteError(error.message || 'Could not save the time reminder.')
    }
  }

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date())
    }, 1000) // Update every second

    return () => clearInterval(timer)
  }, [])

  const saveStoppedSession = async (session) => {
    if (!session?.id || handledSessionIds.current.has(session.id)) return
    handledSessionIds.current.add(session.id)
    setPendingSession(session)
    try {
      const segments = splitSessionByDate(session)
      if (await storage.addStudySessions(segments) !== true) throw new Error('Study session save failed.')
      if (Capacitor.isNativePlatform()) await StudyStopwatch.acknowledge({ id: session.id })
      else if (savedDesktopStopwatch().session?.id === session.id) storeDesktopStopwatch(null)
      for (const { date } of segments) emit(EVENTS.STUDY_SESSIONS_UPDATED, { date })
      setPendingSession(null)
      setStopwatchError('')
    } catch (error) {
      console.error('Error saving study session:', error)
      setStopwatchError('The study session is still pending. Retry to save it.')
    } finally {
      handledSessionIds.current.delete(session.id)
    }
  }

  const syncNativeStopwatch = async () => {
    if (!Capacitor.isNativePlatform() || operating.current) return
    try {
      const state = await StudyStopwatch.getState()
      setStopwatchStartedAt(state.running ? state.startTime : null)
      if (!state.running) setElapsedTime(0)
      if (state.lastSession) await saveStoppedSession(state.lastSession)
    } catch (error) {
      console.error('Error syncing Android stopwatch:', error)
    }
  }

  useEffect(() => {
    if (Capacitor.isNativePlatform()) void syncNativeStopwatch()
    else if (savedDesktopStopwatch().session) void saveStoppedSession(savedDesktopStopwatch().session)
    const visible = () => { if (!document.hidden) void syncNativeStopwatch() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('focus', syncNativeStopwatch)
    return () => {
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('focus', syncNativeStopwatch)
    }
  }, [])

  // Derive elapsed time from the start timestamp so background throttling cannot lose time.
  useEffect(() => {
    if (!isRunning || !stopwatchStartedAt) return
    const updateElapsedTime = () => setElapsedTime(Math.floor((Date.now() - stopwatchStartedAt) / 1000))
    updateElapsedTime()
    const interval = setInterval(updateElapsedTime, 1000)
    return () => clearInterval(interval)
  }, [isRunning, stopwatchStartedAt])

  useEffect(() => {
    loadSessions(selectedDate)
  }, [selectedDate])

  useEffect(() => {
    const unsubscribe = on(EVENTS.STUDY_SESSIONS_UPDATED, ({ date }) => {
      if (date === selectedDate) loadSessions(selectedDate)
    })
    return unsubscribe
  }, [selectedDate])

  const loadSessions = async (date) => {
    let savedSessions
    try { savedSessions = await storage.getStudySessions(date) }
    catch {
      if (date === selectedDateRef.current) setStopwatchError('Could not read saved study time.')
      return
    }
    if (date !== selectedDateRef.current) return
    setSessions(savedSessions || [])

    const totalSeconds = (savedSessions || []).reduce((sum, session) => sum + session.duration, 0)
    setSelectedDayStudyTime(totalSeconds)
  }

  const resetSelectedDayStudyTime = async () => {
    const dateLabel = selectedDate === getToday() ? "today's" : `${selectedDate}'s`
    if (!window.confirm(`Reset ${dateLabel} saved study time? A currently running stopwatch will keep counting.`)) return

    try {
      if (await storage.saveStudySessions(selectedDate, []) !== true) throw new Error('Reset failed')
      emit(EVENTS.STUDY_SESSIONS_UPDATED, { date: selectedDate })
      if (selectedDate === selectedDateRef.current) {
        setSessions([])
        setSelectedDayStudyTime(0)
      }
    } catch (error) {
      console.error('Could not reset selected-day study time:', error)
      setStopwatchError('Could not reset saved study time. Try again.')
    }
  }

  const { start: selectedDayStart, end: selectedDayEnd } = getDateRange(selectedDate)
  const activeSecondsForSelectedDay = isRunning && stopwatchStartedAt
    ? Math.max(0, Math.floor((
      Math.min(time.getTime(), selectedDayEnd) - Math.max(stopwatchStartedAt, selectedDayStart)
    ) / 1000))
    : 0
  const studyTimeForSelectedDay = selectedDayStudyTime + activeSecondsForSelectedDay

  async function operate(action) {
    if (operating.current) return
    operating.current = true
    setBusy(true)
    setStopwatchError('')
    try { await action() }
    catch (error) { setStopwatchError(error.message || 'Could not update the stopwatch.') }
    finally { operating.current = false; setBusy(false) }
  }

  const startStopwatch = () => operate(async () => {
    if (pendingSession) return
    if (Capacitor.isNativePlatform()) {
      const state = await StudyStopwatch.start()
      setStopwatchStartedAt(state.startTime)
    } else {
      const startedAt = Date.now()
      storeDesktopStopwatch({ startedAt })
      setStopwatchStartedAt(startedAt)
    }
  })

  const stopStopwatch = () => operate(async () => {
    let session
    if (Capacitor.isNativePlatform()) {
      session = (await StudyStopwatch.stop()).lastSession
    } else {
      const stoppedAt = Date.now()
      const duration = Math.max(0, Math.floor((stoppedAt - stopwatchStartedAt) / 1000))
      if (duration) {
        session = {
          id: 'study-' + stopwatchStartedAt, duration,
          startTime: new Date(stopwatchStartedAt).toISOString(), endTime: new Date(stoppedAt).toISOString()
        }
      }
      storeDesktopStopwatch(session ? { session } : null)
    }
    setStopwatchStartedAt(null)
    setElapsedTime(0)
    if (session) await saveStoppedSession(session)
  })

  const resetStopwatch = () => operate(async () => {
    if (pendingSession) return
    if (Capacitor.isNativePlatform()) await StudyStopwatch.reset()
    else storeDesktopStopwatch(null)
    setStopwatchStartedAt(null)
    setElapsedTime(0)
  })

  const formatStopwatchTime = (seconds) => {
    const hrs = Math.floor(seconds / 3600)
    const mins = Math.floor((seconds % 3600) / 60)
    const secs = seconds % 60
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  // Format time with seconds
  const formatTime = (date) => {
    return date.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    })
  }

  // Calculate today's completed time (since midnight)
  const getCompletedTime = () => {
    const now = new Date()
    const midnight = new Date(now)
    midnight.setHours(0, 0, 0, 0)
    
    const diff = now - midnight
    const totalSeconds = Math.floor(diff / 1000)
    const hours = Math.floor(totalSeconds / 3600)
    const minutes = Math.floor((totalSeconds % 3600) / 60)
    const seconds = totalSeconds % 60
    
    return { hours, minutes, seconds }
  }

  // Calculate today's remaining time (exactly 24 hours - completed time)
  const getRemainingTime = () => {
    const completed = getCompletedTime()
    const totalSecondsInDay = 24 * 60 * 60
    const completedSeconds = completed.hours * 3600 + completed.minutes * 60 + completed.seconds
    const remainingSeconds = totalSecondsInDay - completedSeconds
    
    const hours = Math.floor(remainingSeconds / 3600)
    const minutes = Math.floor((remainingSeconds % 3600) / 60)
    const seconds = remainingSeconds % 60
    
    return { hours, minutes, seconds }
  }

  // Calculate clock hands angles
  const getClockAngles = () => {
    const hours = time.getHours() % 12
    const minutes = time.getMinutes()
    const seconds = time.getSeconds()
    
    // Clock starts at 12 o'clock (top), so we don't need -90 offset
    const secondAngle = seconds * 6 // 6 degrees per second
    const minuteAngle = minutes * 6 + seconds * 0.1 // 6 degrees per minute + smooth movement
    const hourAngle = hours * 30 + minutes * 0.5 // 30 degrees per hour + smooth movement
    
    return { hourAngle, minuteAngle, secondAngle }
  }

  const { hourAngle, minuteAngle, secondAngle } = getClockAngles()
  const completed = getCompletedTime()
  const remaining = getRemainingTime()

  const formatDuration = (hours, minutes, seconds) => {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
  }

  return (
    <div className="bg-white border-2 border-blue-200 rounded-xl p-6 shadow-sm">
      <div className="grid gap-3 mb-5 sm:grid-cols-2">
        {/* Study Stopwatch */}
        <div className="w-full bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg p-4 border-2 border-purple-200">
          <div className="text-center mb-3">
            <div className="text-sm font-medium text-purple-700 mb-1">Study Stopwatch</div>
            <div className="text-3xl font-mono font-bold text-purple-800 bg-white px-4 py-2 rounded-lg border border-purple-300">
              {formatStopwatchTime(elapsedTime)}
            </div>
          </div>
          <div className="flex gap-2 justify-center">
            {!isRunning ? (
              <button
                onClick={startStopwatch} disabled={busy || !!pendingSession}
                className="px-4 py-2 bg-gradient-to-r from-green-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-green-600 hover:to-emerald-600 transition-all shadow-md active:scale-95 text-sm min-h-[44px]"
              >
                Start
              </button>
            ) : (
              <button
                onClick={stopStopwatch} disabled={busy}
                className="px-4 py-2 bg-gradient-to-r from-red-500 to-rose-500 text-white font-semibold rounded-lg hover:from-red-600 hover:to-rose-600 transition-all shadow-md active:scale-95 text-sm min-h-[44px]"
              >
                Stop
              </button>
            )}
            <button
              onClick={resetStopwatch} disabled={busy || !!pendingSession}
              className="px-4 py-2 bg-gradient-to-r from-slate-500 to-gray-500 text-white font-semibold rounded-lg hover:from-slate-600 hover:to-gray-600 transition-all shadow-md active:scale-95 text-sm min-h-[44px]"
            >
              Reset
            </button>
          </div>
        </div>

        {stopwatchError && <p role="alert" className="mt-2 text-sm text-rose-700">{stopwatchError}</p>}
        {pendingSession && <button type="button" disabled={busy} onClick={() => void operate(() => saveStoppedSession(pendingSession))}
          className="mt-2 min-h-11 rounded-lg border border-blue-300 px-3 text-sm font-semibold text-blue-800">Retry saving session</button>}

        {/* Selected Day's Total Study Time */}
        <div className="w-full bg-gradient-to-r from-blue-50 to-cyan-50 rounded-lg p-4 border-2 border-blue-200">
          <div className="text-center">
            <div className="text-sm font-medium text-blue-700 mb-1">
              {selectedDate === getToday() ? "Today's Study Time" : `Study Time · ${selectedDate}`}
            </div>
            <div className="text-2xl font-mono font-bold text-blue-800">
              {formatStopwatchTime(studyTimeForSelectedDay)}
            </div>
            <div className="text-xs text-blue-600">
              Total from {sessions.length + (activeSecondsForSelectedDay > 0 ? 1 : 0)} session(s)
            </div>
            <button
              type="button"
              onClick={resetSelectedDayStudyTime}
              disabled={sessions.length === 0}
              className="mt-3 rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Reset saved study time
            </button>
            {isRunning && activeSecondsForSelectedDay > 0 && (
              <p className="mt-2 text-xs text-blue-600">The active stopwatch continues and is not reset.</p>
            )}
          </div>
        </div>
      </div>
      <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
        <svg className="w-6 h-6 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        Real-Time Clock
      </h2>

      {/* Time Quote */}
      <div className="mb-4 rounded-lg border-2 border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-3">
        {isEditingQuote ? (
          <form onSubmit={saveTimeQuote}>
            <label htmlFor="time-reminder-input" className="sr-only">Time reminder</label>
            <textarea
              id="time-reminder-input"
              autoFocus
              value={quoteDraft}
              onChange={event => setQuoteDraft(event.target.value)}
              maxLength={300}
              rows={3}
              className="w-full resize-y rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            {quoteError && <p role="alert" className="mt-2 text-xs font-medium text-red-700">{quoteError}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setIsEditingQuote(false); setQuoteError('') }}
                className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white"
              >
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                Save reminder
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-start gap-2">
            <div className="flex-1 text-center">
              <p className="text-sm font-bold italic text-slate-700">“{quote}”</p>
              <p className="mt-1 text-xs font-semibold text-slate-600">Your time reminder</p>
            </div>
            <button
              type="button"
              onClick={() => { setQuoteDraft(quote); setIsEditingQuote(true); setQuoteError('') }}
              title="Edit time reminder"
              aria-label="Edit time reminder"
              className="rounded-lg p-2 text-blue-700 hover:bg-white"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center space-y-4">
        {/* Analog Clock */}
        <div className="relative w-32 h-32 bg-white rounded-full shadow-lg border-4 border-blue-200">
          {/* Clock face numbers */}
          <div className="absolute inset-0">
            {[12, 3, 6, 9].map((num, index) => {
              const positions = {
                12: 'top-2 left-1/2 -translate-x-1/2',
                3: 'right-2 top-1/2 -translate-y-1/2',
                6: 'bottom-2 left-1/2 -translate-x-1/2',
                9: 'left-2 top-1/2 -translate-y-1/2'
              }
              return (
                <div
                  key={num}
                  className={`absolute text-sm font-bold text-slate-700 ${positions[num]}`}
                >
                  {num}
                </div>
              )
            })}
          </div>

          {/* Center dot */}
          <div className="absolute top-1/2 left-1/2 w-2 h-2 bg-slate-800 rounded-full -translate-x-1/2 -translate-y-1/2 z-30"></div>

          {/* Hour hand */}
          <div
            className="absolute top-1/2 left-1/2 w-1 h-8 bg-slate-800 rounded-full"
            style={{
              transform: `translate(-50%, -100%) rotate(${hourAngle}deg)`,
              transformOrigin: 'center bottom'
            }}
          ></div>

          {/* Minute hand */}
          <div
            className="absolute top-1/2 left-1/2 w-0.5 h-10 bg-slate-600 rounded-full"
            style={{
              transform: `translate(-50%, -100%) rotate(${minuteAngle}deg)`,
              transformOrigin: 'center bottom'
            }}
          ></div>

          {/* Second hand */}
          <div
            className="absolute top-1/2 left-1/2 w-0.5 h-11 bg-blue-500 rounded-full z-20"
            style={{
              transform: `translate(-50%, -100%) rotate(${secondAngle}deg)`,
              transformOrigin: 'center bottom'
            }}
          ></div>
        </div>

        {/* Digital Time */}
        <div className="text-center">
          <div className="text-3xl font-mono font-bold text-slate-800 bg-slate-100 px-4 py-2 rounded-lg border border-blue-200">
            {formatTime(time)}
          </div>
          <div className="text-xs text-slate-600 mt-1">Device local time</div>
        </div>

        {/* Today's Completed Time */}
        <div className="w-full bg-gradient-to-r from-emerald-50 to-green-50 rounded-lg p-4 border-2 border-emerald-200">
          <div className="text-center">
            <div className="text-sm font-medium text-emerald-700 mb-1">Today Completed</div>
            <div className="text-2xl font-mono font-bold text-emerald-800">
              {formatDuration(completed.hours, completed.minutes, completed.seconds)}
            </div>
            <div className="text-xs text-emerald-600">Since midnight</div>
          </div>
        </div>

        {/* Today's Remaining Time */}
        <div className="w-full bg-gradient-to-r from-amber-50 to-orange-50 rounded-lg p-4 border-2 border-amber-200">
          <div className="text-center">
            <div className="text-sm font-medium text-amber-700 mb-1">Today Remaining</div>
            <div className="text-2xl font-mono font-bold text-amber-800">
              {formatDuration(remaining.hours, remaining.minutes, remaining.seconds)}
            </div>
            <div className="text-xs text-amber-600">Until next midnight</div>
          </div>
        </div>


      </div>
    </div>
  )
}

export default RealTimeClock
