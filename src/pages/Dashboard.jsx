import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import Header from '../components/Header.jsx'
import MobileBottomNav from '../components/MobileBottomNav.jsx'
import CountdownPanel from '../components/CountdownPanel.jsx'
import HabitTracker from '../components/HabitTracker.jsx'
import DailyNotesCalendar from '../components/DailyNotesCalendar.jsx'
import QuotesModal from '../components/QuotesModal.jsx'
import DailyQuote from '../components/DailyQuote.jsx'
import NoteDetailModal from '../components/NoteDetailModal.jsx'
import DailyStudyTargets from '../components/DailyStudyTargets.jsx'
import DailyHomeTasks from '../components/DailyHomeTasks.jsx'
import ThingsToRemember from '../components/ThingsToRemember.jsx'
import RealTimeClock from '../components/RealTimeClock.jsx'
import TimeAlarmsPanel from '../features/alarms/TimeAlarmsPanel.jsx'
import GoalsTracker from '../components/GoalsTracker.jsx'
import TrackerSettings from '../components/TrackerSettings.jsx'
import WalkthroughDialog from '../features/walkthrough/WalkthroughDialog.jsx'
import { needsStorageSetup, StorageSetup } from '../components/LibraryStorageSettings.jsx'
import ModalDialog from '../components/ModalDialog.jsx'
import storage from '../utils/fileStorage.js'
import { getToday, calculateStreak, dailyProgress, fixedHabitsForDay } from '../utils/dateUtils.js'
import { dailyChecklistForDate } from '../utils/dailyChecklist.js'
import { EVENTS, on } from '../utils/events.js'
import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { handleAppBack, useAppBackHandler } from '../utils/backNavigation.js'

const EpisodesTrackerModal = lazy(() => import('../components/EpisodesTrackerModal.jsx'))
const AppLimitsModal = lazy(() => import('../components/AppLimitsModal.jsx'))
const PFLSWorkspace = lazy(() => import('../features/pfls/PFLSWorkspace.jsx'))
const loadingFeature = <p role="status" className="p-6 text-slate-700">Loading…</p>

const DEFAULT_FIXED_HABITS = [
  "Practicing Aptitude",
  "Watching Misfits Episodes",
  "Workout",
  "Not watching unwanted content",
  "Waking up early morning",
  "Sleeping early",
  "Having food on time"
]

const DEFAULT_QUOTES = [
  "Discipline beats motivation",
  "Consistency creates success",
  "Small steps every day",
  "Progress over perfection",
  "Stay focused, stay determined"
]

const DEFAULT_TIME_QUOTE = 'Time wasted is life wasted. Your future self is watching.'

function Dashboard() {
  // Core data state
  const [fixedHabits, setFixedHabits] = useState(DEFAULT_FIXED_HABITS)
  const [quotes, setQuotes] = useState(DEFAULT_QUOTES)
  const [timeQuote, setTimeQuote] = useState(DEFAULT_TIME_QUOTE)
  const [isLoading, setIsLoading] = useState(true)
  const [storageError, setStorageError] = useState('')
  
  // Date and progress tracking
  const [selectedDate, setSelectedDate] = useState(getToday())
  const [selectedDateProgress, setSelectedDateProgress] = useState(0)
  const [currentStreak, setCurrentStreak] = useState(0)
  const lastCalendarDate = useRef(getToday())
  const viewedDate = useRef(selectedDate)
  
  // Quote management
  const [quoteChangeTrigger, setQuoteChangeTrigger] = useState(0)
  const [usedQuotes, setUsedQuotes] = useState([])
  
  // Modal states
  const [showQuotesModal, setShowQuotesModal] = useState(false)
  const [showClockStudy, setShowClockStudy] = useState(false)
  const [timeView, setTimeView] = useState('Study')
  const [showDailyNotesModal, setShowDailyNotesModal] = useState(false)
  const [showMisfitsModal, setShowMisfitsModal] = useState(false)
  const [showPFLS, setShowPFLS] = useState(false)
  const [showGoalsModal, setShowGoalsModal] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showWalkthrough, setShowWalkthrough] = useState(false)
  const [showStorageSetup, setShowStorageSetup] = useState(needsStorageSetup)
  const [showAppLimits, setShowAppLimits] = useState(false)
  const [showNoteDetail, setShowNoteDetail] = useState(null)
  const [selectedNoteDate, setSelectedNoteDate] = useState(null)

  useEffect(() => on(EVENTS.QUOTES_UPDATED, setQuotes), [])

  // Initial load sequence
  useEffect(() => {
    const initializeData = async () => {
      try {
        const data = await storage.getAll()
        
        // Initialize fixed habits list
        if (!data.fixedHabitsList) {
          await storage.saveFixedHabitsList(DEFAULT_FIXED_HABITS)
        } else {
          setFixedHabits(data.fixedHabitsList)
        }
        
        // Initialize quotes
        if (!Array.isArray(data.quotes)) {
          await storage.saveQuotes(DEFAULT_QUOTES)
        } else {
          setQuotes(data.quotes)
        }
        setTimeQuote(typeof data.timeQuote === 'string' && data.timeQuote.trim()
          ? data.timeQuote
          : DEFAULT_TIME_QUOTE)
        
        // Calculate initial progress and streak
        await recalculateMetrics(data)
      } catch (error) {
        console.error('Error initializing data:', error)
        setStorageError('Could not read saved records. Check the active storage location and reopen Daily Tracker.')
        setFixedHabits(DEFAULT_FIXED_HABITS)
        setQuotes(DEFAULT_QUOTES)
      } finally {
        // Always stop loading, even if there was an error
        setIsLoading(false)
      }
    }
    
    // Set a maximum timeout of 5 seconds for loading
    const timeoutId = setTimeout(() => {
      console.warn('Loading timeout reached, forcing load completion')
      setIsLoading(false)
    }, 5000)
    
    initializeData().finally(() => {
      clearTimeout(timeoutId)
    })
  }, [])

  // Listen for habit updates to recalculate metrics and trigger quote change
  useEffect(() => {
    let active = true
    let revision = 0
    const refreshMetrics = async () => {
      const request = ++revision
      try {
        const data = await storage.getAll()
        if (active && request === revision) recalculateMetrics(data, selectedDate)
      } catch (error) {
        if (active && request === revision) setStorageError('Could not read saved progress.')
        console.error('Could not load progress:', error)
      }
    }
    const handleProgressChange = () => {
      void refreshMetrics()
      setQuoteChangeTrigger(prev => prev + 1)
    }
    void refreshMetrics()
    const unsubscribe = on(EVENTS.HABITS_UPDATED, handleProgressChange)
    const unsubStudyTargets = on(EVENTS.STUDY_TARGETS_UPDATED, handleProgressChange)

    const unsubNotes = on(EVENTS.NOTES_UPDATED, async (payload) => {
      // Trigger quote change on notes update
      setQuoteChangeTrigger(prev => prev + 1)
    })

    const unsubMisfits = on(EVENTS.MISFITS_UPDATED, async (payload) => {
      // Trigger quote change on misfits update
      setQuoteChangeTrigger(prev => prev + 1)
    })

    const unsubCountdown = on(EVENTS.COUNTDOWN_UPDATED, async (payload) => {
      // Trigger quote change on countdown update
      setQuoteChangeTrigger(prev => prev + 1)
    })
    
    return () => {
      active = false
      unsubscribe()
      unsubStudyTargets()
      unsubNotes()
      unsubMisfits()
      unsubCountdown()
    }
  }, [fixedHabits, selectedDate])

  useEffect(() => {
    const refreshCalendarDate = () => {
      const today = getToday()
      if (today === lastCalendarDate.current) return

      const previousToday = lastCalendarDate.current
      lastCalendarDate.current = today
      if (selectedDate === previousToday) {
        viewedDate.current = today
        setSelectedDate(today)
      }
    }

    const timer = setInterval(refreshCalendarDate, 30000)
    document.addEventListener('visibilitychange', refreshCalendarDate)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshCalendarDate)
    }
  }, [fixedHabits, selectedDate])

  // Recalculate progress and streak
  const recalculateMetrics = (data, date = selectedDate) => {
    if (viewedDate.current !== date) return
    const template = data.fixedHabitsList ?? fixedHabits
    const day = data[date]
    const currentHabits = date === getToday() ? fixedHabitsForDay(day?.habits, template, true) : undefined
    const { fixed, custom } = dailyChecklistForDate(data, date, 'studyTargets')
    setSelectedDateProgress(dailyProgress(day, currentHabits, [...fixed, ...custom]))
    setCurrentStreak(calculateStreak(data, template))
  }

  const handleOpenQuotes = () => setShowQuotesModal(true)

  const handleDailyNotesClick = () => {
    setShowDailyNotesModal(true)
  }

  const handleDayClick = (date) => {
    setSelectedNoteDate(date)
    setShowNoteDetail(true)
    // Don't close calendar, keep it open in background
  }

  const handleNoteDetailClose = () => {
    setShowNoteDetail(false)
    setSelectedNoteDate(null)
    // Keep calendar open
  }

  const handleDashboardBack = () => {
    if (showAppLimits) setShowAppLimits(false)
    else if (showSettings) setShowSettings(false)
    else if (showNoteDetail) handleNoteDetailClose()
    else if (showDailyNotesModal) setShowDailyNotesModal(false)
    else if (showQuotesModal) setShowQuotesModal(false)
    else if (showClockStudy) setShowClockStudy(false)
    else if (showMisfitsModal) setShowMisfitsModal(false)
    else if (showGoalsModal) setShowGoalsModal(false)
    else if (showPFLS) setShowPFLS(false)
    else return false
    return true
  }
  useAppBackHandler(handleDashboardBack, true, 1)

  useEffect(() => {
    let backButtonListener
    let isMounted = true
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && handleAppBack()) event.preventDefault()
    }

    window.addEventListener('keydown', handleKeyDown)
    if (Capacitor.isNativePlatform()) {
      App.addListener('backButton', ({ canGoBack }) => {
        if (handleAppBack()) return
        if (canGoBack) window.history.back()
        else App.exitApp()
      }).then(listener => {
        if (isMounted) backButtonListener = listener
        else listener.remove()
      }).catch(error => {
        console.error('Could not register Android back-button handling:', error)
      })
    }

    return () => {
      isMounted = false
      window.removeEventListener('keydown', handleKeyDown)
      backButtonListener?.remove()
    }
  }, [])

  const handleViewingDateChange = (date) => {
    viewedDate.current = date
    setSelectedDate(date)
  }

  const handleQuotesChange = (newQuotes) => {
    setQuotes(newQuotes)
    setQuoteChangeTrigger(prev => prev + 1)
    setUsedQuotes([]) // Reset used quotes when list changes
  }

  const handleTimeQuoteSave = async (quote) => {
    const result = await storage.updateData(data => { data.timeQuote = quote })
    if (result !== true) throw new Error('Your time reminder could not be saved.')
    setTimeQuote(quote)
  }

  const handleMoveToDayFromCalendar = (date) => {
    handleViewingDateChange(date)
    setShowDailyNotesModal(false)
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl font-semibold text-gray-600">Loading...</div>
      </div>
    )
  }

  if (showPFLS) {
    return <Suspense fallback={loadingFeature}><PFLSWorkspace onClose={() => setShowPFLS(false)} /></Suspense>
  }

  const isFeatureOpen = showQuotesModal || showDailyNotesModal || showMisfitsModal || showGoalsModal ||
    showAppLimits || showNoteDetail || showClockStudy || showSettings || showStorageSetup || showWalkthrough

  return (
    <div className="min-h-screen p-2 sm:p-3 md:p-4 pb-20 sm:pb-8 safe-area-bottom">
      <div className="container mx-auto px-2 sm:px-3 md:px-4 max-w-6xl">
        {/* Header with 5 Action Buttons */}
        <Header 
          onClockStudyClick={() => setShowClockStudy(true)}
          onDailyNotesClick={handleDailyNotesClick}
          onMisfitsClick={() => setShowMisfitsModal(true)}
          onPFLSClick={() => setShowPFLS(true)}
          onGoalsClick={() => setShowGoalsModal(true)}
          onSettingsClick={() => setShowSettings(true)}
          selectedDate={selectedDate}
          streak={currentStreak}
        />
        {storageError && <p role="alert" className="mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{storageError}</p>}

        <div className="mb-3 flex justify-end">
          <button type="button" onClick={() => setShowWalkthrough(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 text-sm font-semibold text-indigo-800 shadow-sm hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.5v13l11-6.5-11-6.5Z" />
            </svg>
            Watch app tour
          </button>
        </div>

        {/* Daily Quote Card */}
        <div className="max-w-4xl mx-auto mb-2 sm:mb-4">
          <DailyQuote 
            quotes={quotes} 
            changeTrigger={quoteChangeTrigger}
            usedQuotes={usedQuotes}
            setUsedQuotes={setUsedQuotes}
            onManageQuotes={handleOpenQuotes}
          />
        </div>

        {/* Viewing Date Badge with Progress */}
        <div className="text-center mb-3 sm:mb-6 space-y-1 sm:space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1.5 sm:px-4 sm:py-2 bg-white/50 backdrop-blur-sm rounded-full border border-white/30 shadow-sm text-xs sm:text-sm font-medium text-gray-700">
            <svg className="w-3 h-3 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            {selectedDate}
          </span>
          <div className="flex items-center justify-center gap-2">
            <span className="text-xs sm:text-sm text-gray-600">
              {selectedDate === getToday() ? "Today's Progress:" : "Selected Day's Progress:"}
            </span>
            <span className="text-xs sm:text-sm font-bold text-blue-600">{Math.round(selectedDateProgress)}%</span>
          </div>
        </div>

        {/* Grid Layout for Main Cards - Mobile-first single column */}
        <div className="grid grid-cols-1 items-start md:grid-cols-2 gap-3 sm:gap-4 md:gap-5 lg:gap-6">
          {/* Row 1: Countdown + Habits */}
          <div>
            <CountdownPanel />
          </div>
          <div>
            <HabitTracker 
              fixedHabits={fixedHabits} 
              selectedDate={selectedDate}
              onFixedHabitsChange={setFixedHabits}
            />
          </div>
          {/* Row 2: Study Targets */}
          <div className="h-full col-span-1 md:col-span-2">
            <DailyStudyTargets selectedDate={selectedDate} />
          </div>

          {/* Row 3: Home Tasks */}
          <div id="home-tasks-section" className="h-full col-span-1 md:col-span-2">
            <DailyHomeTasks selectedDate={selectedDate} />
          </div>

          <div className="col-span-1 md:col-span-2">
            <ThingsToRemember />
          </div>
        </div>
      </div>

      <ModalDialog open={showClockStudy} onClose={() => setShowClockStudy(false)} labelledBy="time-study-title">
            <section
              className="mx-auto my-2 max-w-2xl rounded-2xl bg-white p-3 shadow-2xl sm:my-6 sm:p-5"
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 id="time-study-title" className="text-xl font-bold text-slate-800">Time &amp; Study</h2>
                <button
                  type="button"
                  onClick={() => setShowClockStudy(false)}
                  aria-label="Close Time & Study"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-slate-600 hover:bg-slate-100"
                >
                  ×
                </button>
              </div>
              <div aria-label="Time and study tools" className="mb-4 flex gap-2">
                {['Study', 'Timer', 'Alarms'].map(view => (
                  <button key={view} type="button" aria-pressed={view === timeView}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold ${view === timeView ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-700'}`}
                    onClick={() => setTimeView(view)}>{view}</button>
                ))}
              </div>
              <div hidden={timeView !== 'Study'}>
                <RealTimeClock selectedDate={selectedDate} quote={timeQuote} onQuoteSave={handleTimeQuoteSave} />
              </div>
              <div hidden={timeView === 'Study'}>
                <TimeAlarmsPanel view={timeView} />
              </div>
            </section>
      </ModalDialog>

      {/* Mobile Bottom Navigation */}
      {!isFeatureOpen && <MobileBottomNav
        onClockStudyClick={() => setShowClockStudy(true)}
        onDailyNotesClick={handleDailyNotesClick}
        onMisfitsClick={() => setShowMisfitsModal(true)}
        onPFLSClick={() => setShowPFLS(true)}
        onGoalsClick={() => setShowGoalsModal(true)}
        onSettingsClick={() => setShowSettings(true)}
      />}

      {showWalkthrough && <WalkthroughDialog onClose={() => setShowWalkthrough(false)} />}

      {/* Modals */}
      {showQuotesModal && (
        <QuotesModal 
          quotes={quotes}
          onClose={() => setShowQuotesModal(false)}
          onQuotesChange={handleQuotesChange}
        />
      )}

      {showMisfitsModal && (
        <Suspense fallback={loadingFeature}><EpisodesTrackerModal
          onClose={() => setShowMisfitsModal(false)}
        /></Suspense>
      )}

      {showDailyNotesModal && (
        <DailyNotesCalendar 
          fixedHabits={fixedHabits}
          selectedDate={selectedDate}
          onClose={() => setShowDailyNotesModal(false)}
          onDayClick={handleDayClick}
          onMoveToDay={handleMoveToDayFromCalendar}
        />
      )}

      {showGoalsModal && (
        <GoalsTracker 
          onClose={() => setShowGoalsModal(false)}
        />
      )}

      {showStorageSetup && <StorageSetup onClose={() => setShowStorageSetup(false)} />}

      {showSettings && <TrackerSettings
        onClose={() => setShowSettings(false)}
        onAppLimits={Capacitor.getPlatform() === "android" ? () => {
          setShowSettings(false)
          setShowAppLimits(true)
        } : undefined}
      />}

      {showAppLimits && (
        <Suspense fallback={loadingFeature}><AppLimitsModal onClose={() => setShowAppLimits(false)} /></Suspense>
      )}

      {showNoteDetail && selectedNoteDate && (
        <NoteDetailModal 
          date={selectedNoteDate}
          onClose={handleNoteDetailClose}
        />
      )}
    </div>
  )
}

export default Dashboard
