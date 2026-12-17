import { useState, useEffect } from 'react'
import { isValid, parseISO } from 'date-fns'
import storage from '../utils/fileStorage.js'
import { calculateCountdown, formatDisplayDate } from '../utils/dateUtils.js'
import { emit, on, EVENTS, COUNTDOWN_UPDATED } from '../utils/events.js'

function CountdownPanel() {
  const [saved, setSaved] = useState(null)
  const [draft, setDraft] = useState(null)
  const [now, setNow] = useState(() => new Date())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const loadCountdown = async () => {
      try {
        const data = await storage.getCountdown()
        const date = data?.date || data?.targetDate
        if (active) setSaved(date && isValid(parseISO(date)) ? { date, title: data.title || '' } : null)
      } catch {
        if (active) setError('Could not load the countdown.')
      }
    }
    loadCountdown()
    
    // Listen for undo/redo events
    const unsubscribeCountdown = on(EVENTS.COUNTDOWN_UPDATED, (payload) => {
      if (payload?.action === 'undo' || payload?.action === 'redo') {
        loadCountdown()
      }
    })
    
    const refresh = () => setNow(new Date())
    const interval = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      unsubscribeCountdown()
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  async function save(value) {
    setBusy(true)
    setError('')
    try {
      if (await storage.saveCountdown(value) !== true) throw new Error('Save failed')
      setSaved(value)
      setDraft(null)
      emit(COUNTDOWN_UPDATED, value)
    } catch {
      setError('Could not save the countdown change. Try again.')
    } finally { setBusy(false) }
  }

  // Get color based on days remaining - professional muted palette
  const getCountdownStyle = (days) => {
    if (days < 0) return 'bg-slate-500 text-white'        // Past date
    if (days <= 7) return 'bg-slate-800 text-white'      // Urgent: <7 days
    if (days <= 14) return 'bg-slate-600 text-white'      // Near: 7-14 days
    if (days <= 30) return 'bg-slate-500 text-white'      // Mid: 15-30 days
    return 'bg-slate-400 text-white'                      // Far: >30 days
  }

  const countdown = saved && calculateCountdown(saved.date, now)
  const styleClass = countdown && getCountdownStyle(countdown.overdue ? -countdown.days : countdown.days)

  return (
    <div className="bg-white border-2 border-blue-200 rounded-xl p-6 flex flex-col shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <svg className="w-6 h-6 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Countdown
        </h2>
      </div>

      <div className="flex-grow flex flex-col">
        {error && <p role="alert" className="mb-2 text-sm text-rose-700">{error}</p>}
        {draft ? (
          <form onSubmit={event => { event.preventDefault(); void save({ ...draft, title: draft.title.trim() }) }}
            className="space-y-3 p-4 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-lg border-2 border-blue-200">
            <input
              type="text"
              placeholder="Target name (e.g., Exam Date)"
              value={draft.title} required aria-label="Countdown name" disabled={busy}
              onChange={e => setDraft({ ...draft, title: e.target.value })}
              className="w-full px-3 py-2 border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <input
              type="date"
              value={draft.date} required aria-label="Countdown date" disabled={busy}
              onChange={e => setDraft({ ...draft, date: e.target.value })}
              className="w-full px-3 py-2 border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex gap-2">
              <button type="submit" disabled={busy || !draft.title.trim() || !draft.date} className="px-4 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-semibold rounded-lg hover:from-blue-600 hover:to-indigo-600 transition-all shadow-md flex-1 disabled:opacity-50">
                Save
              </button>
              <button type="button" disabled={busy} onClick={() => { setDraft(null); setError('') }} className="px-4 py-2 bg-slate-100 text-slate-600 font-semibold rounded-lg hover:bg-slate-200 transition-all flex-1">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="text-center flex-grow flex flex-col justify-center">
            {countdown ? (
              <>
                <p className="break-words text-slate-700 mb-2 font-medium text-lg">{saved.title}</p>
                <p className="text-sm text-slate-600 mb-4">{formatDisplayDate(parseISO(saved.date))}</p>

                <div className={`${styleClass} rounded-xl p-6 mb-4 shadow-lg`}>
                  <div className="flex items-baseline justify-center gap-2">
                    <span className="text-5xl font-bold text-white">{countdown.days}</span>
                  </div>
                  <p className="text-white/90 text-sm mt-1 font-medium">{countdown.message}</p>
                </div>

                <div className="flex gap-2 justify-center">
                  <button disabled={busy} onClick={() => setDraft(saved)} className="px-4 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-semibold rounded-lg hover:from-blue-600 hover:to-indigo-600 transition-all shadow-md text-sm">
                    Edit
                  </button>
                  <button disabled={busy} onClick={() => void save(null)} className="px-4 py-2 bg-slate-100 text-slate-600 font-semibold rounded-lg hover:bg-slate-200 transition-all text-sm">
                    Clear
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-slate-500 mb-4">No countdown set</p>
                <button onClick={() => setDraft({ date: '', title: '' })} className="px-6 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 text-white font-semibold rounded-lg hover:from-blue-600 hover:to-indigo-600 transition-all shadow-md">
                  Set Countdown
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default CountdownPanel
