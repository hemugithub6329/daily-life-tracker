function MobileBottomNav({
  onClockStudyClick,
  onDailyNotesClick,
  onMisfitsClick,
  onPFLSClick,
  onGoalsClick,
  onSettingsClick
}) {
  const navItems = [
    {
      id: 'time-study',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      label: 'Time',
      onClick: onClockStudyClick
    },
    {
      id: 'dailynotes',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
      label: 'Calendar',
      onClick: onDailyNotesClick
    },
    {
      id: 'misfits',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
      label: 'Tracker',
      onClick: onMisfitsClick
    },
    {
      id: 'goals',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12l5 5L20 7" />
        </svg>
      ),
      label: 'Goals',
      onClick: onGoalsClick
    },
    {
      id: 'pfls',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7.5A2.5 2.5 0 015.5 5h13A2.5 2.5 0 0121 7.5v9a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 16.5v-9zM3 9h18m-5 5h2" />
        </svg>
      ),
      label: 'Money',
      onClick: onPFLSClick
    },
    {
      id: 'settings',
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7h16M4 12h16M4 17h16M8 5v4m8 1v4m-6 1v4" />
        </svg>
      ),
      label: 'Settings',
      onClick: onSettingsClick
    }
  ]

  return (
    <nav aria-label="Main navigation" className="fixed bottom-0 left-0 right-0 bg-gradient-to-r from-blue-500 to-indigo-500 backdrop-blur-lg border-t border-white/20 shadow-2xl sm:hidden z-50 safe-area-bottom">
      <div className="flex justify-around items-center h-16 pb-safe">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-white/90 transition-all hover:text-white active:scale-95 active:text-white min-h-[64px]"
          >
            {item.icon}
            <span className="text-[10px] font-medium">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>

  )
}

export default MobileBottomNav