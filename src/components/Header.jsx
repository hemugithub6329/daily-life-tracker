import { format, parseISO } from 'date-fns'
import { getToday } from '../utils/dateUtils.js'

function Header({ 
  onClockStudyClick,
  onDailyNotesClick, 
  onMisfitsClick, 
  onPFLSClick,
  onGoalsClick,
  onSettingsClick,
  selectedDate,
  streak = 0
}) {
  const today = getToday()
  const todayLabel = format(parseISO(today), 'EEE, MMM d, yyyy')
  const selectedDateLabel = format(parseISO(selectedDate), 'EEE, MMM d, yyyy')

  const buttons = [
    {
      id: 'time-study',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      label: 'Time & Study',
      onClick: onClockStudyClick
    },
    {
      id: 'dailynotes',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
      label: 'Calendar',
      onClick: onDailyNotesClick
    },
    {
      id: 'misfits',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
      label: 'Tracker',
      onClick: onMisfitsClick
    },
    {
      id: 'goals',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12l5 5L20 7" />
        </svg>
      ),
      label: 'Goals',
      onClick: onGoalsClick
    },
    {
      id: 'pfls',
      icon: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7.5A2.5 2.5 0 015.5 5h13A2.5 2.5 0 0121 7.5v9a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 16.5v-9zM3 9h18m-5 5h2" />
        </svg>
      ),
      label: 'Money',
      onClick: onPFLSClick
    },
    {
      id: 'settings',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4" />
        </svg>
      ),
      label: 'Settings',
      onClick: onSettingsClick
    }
  ]

  return (
    <header className="bg-gradient-to-br from-blue-500 to-indigo-500 rounded-2xl p-3 sm:p-5 md:p-6 mb-3 sm:mb-5 md:mb-6 shadow-2xl border border-white/20">
      {/* Mobile-optimized header */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 mb-3 sm:mb-4">
        <div className="flex items-center gap-2 sm:gap-4">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center flex-shrink-0 shadow-lg">
            <svg className="w-6 h-6 sm:w-7 sm:h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg sm:text-2xl md:text-3xl font-bold text-white tracking-tight leading-tight">
              Daily Tracker
            </h1>
            <p className="text-xs sm:text-sm text-white/80 hidden sm:block">Track your progress, achieve your goals</p>
            <p className="text-[10px] sm:text-xs text-white/90 mt-0.5">
              Today: {todayLabel}
            </p>
            {selectedDate !== today && (
              <p className="text-[10px] sm:text-xs text-white font-semibold">
                Viewing: {selectedDateLabel}
              </p>
            )}
          </div>
        </div>
        
        {/* Streak badge - enhanced design */}
        <div className="flex items-center gap-2 bg-white/20 backdrop-blur-sm rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 shadow-lg border border-white/30">
          <svg className="w-4 h-4 sm:w-5 sm:h-5 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
          </svg>
          <div className="flex flex-col">
            <span className="text-sm sm:text-base font-bold text-white leading-tight">{streak}</span>
            <span className="text-[10px] sm:text-xs text-white/80 leading-tight">Day{streak !== 1 ? 's' : ''}</span>
          </div>
        </div>
      </div>
      
      {/* Action buttons - hide on mobile, show on tablet+ */}
      <div className="hidden sm:flex justify-center">
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 w-full max-w-5xl">
          {buttons.map((btn) => (
            <button
              key={btn.id}
              onClick={btn.onClick}
              type="button"
              className="flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl bg-white px-2 py-2.5 font-medium text-slate-800 shadow-sm transition hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              title={btn.label}
            >
              {btn.icon}
              <span className="text-xs sm:text-sm">{btn.label}</span>
            </button>
          ))}
        </div>
      </div>
    </header>
  )
}

export default Header
