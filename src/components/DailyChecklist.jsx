import { useEffect, useRef, useState } from 'react'
import { ListItemActions, ListItemEditor, ManageButton } from './ListManageActions.jsx'
import { checklistStats } from '../utils/dailyChecklist.js'
import { getToday } from '../utils/dateUtils.js'
import { emit, EVENTS, on } from '../utils/events.js'
import storage from '../utils/fileStorage.js'

const styles = {
  studyTargets: {
    title: 'Daily Study Targets', label: 'study target', event: EVENTS.STUDY_TARGETS_UPDATED,
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
    border: 'border-blue-200', iconColor: 'text-blue-600',
    panel: 'from-blue-50 to-indigo-50 border-blue-200', input: 'border-blue-300 focus:ring-blue-500',
    button: 'from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600',
    row: 'border-blue-200 hover:border-blue-400', check: 'border-blue-400 hover:border-blue-500 hover:bg-blue-50',
    progress: 'from-blue-400 to-blue-600'
  },
  homeTasks: {
    title: 'Daily Home Tasks', label: 'home task', event: EVENTS.HOME_TASKS_UPDATED,
    icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
    border: 'border-orange-200', iconColor: 'text-orange-600',
    panel: 'from-orange-50 to-amber-50 border-orange-200', input: 'border-orange-300 focus:ring-orange-500',
    button: 'from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600',
    row: 'border-orange-200 hover:border-orange-400', check: 'border-orange-400 hover:border-orange-500 hover:bg-orange-50',
    progress: 'from-orange-400 to-orange-600'
  }
}

const itemKey = (item, index) => item.id ?? index

export default function DailyChecklist({ kind, selectedDate }) {
  const style = styles[kind]
  const [loaded, setLoaded] = useState(null)
  const [draft, setDraft] = useState({ fixed: '', custom: '' })
  const [managing, setManaging] = useState(false)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const currentDate = useRef(selectedDate)
  currentDate.current = selectedDate
  const today = selectedDate === getToday()

  useEffect(() => {
    let active = true
    let revision = 0
    setLoaded(null)
    setDraft({ fixed: '', custom: '' })
    setManaging(false)
    setEditing(null)
    setError('')
    async function refresh() {
      const request = ++revision
      try {
        const checklist = await storage.getDailyChecklist(selectedDate, kind)
        if (active && request === revision) setLoaded({ date: selectedDate, ...checklist })
      } catch {
        if (active && request === revision) setError(`Could not load ${style.label}s.`)
      }
    }
    void refresh()
    const unsubscribe = on(style.event, refresh)
    window.addEventListener('state-restored', refresh)
    return () => {
      active = false
      unsubscribe()
      window.removeEventListener('state-restored', refresh)
    }
  }, [selectedDate, kind, style])

  async function save(group, transform, revisePlan = false, onSuccess) {
    if (savingRef.current || loaded?.date !== selectedDate) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      const result = await storage.updateDailyChecklist(selectedDate, kind, current => ({
        ...current, [group]: transform(current[group])
      }), revisePlan)
      if (currentDate.current === selectedDate) {
        setLoaded({ date: selectedDate, ...result })
        onSuccess?.()
      }
      emit(style.event, { date: selectedDate })
    } catch (failure) {
      if (currentDate.current === selectedDate) setError(failure.message || 'Could not save the change. Try again.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function checkFixedName(items, text, except) {
    if (items.some((item, index) => itemKey(item, index) !== except && item.text.trim().toLowerCase() === text.toLowerCase())) {
      throw new Error(`A fixed ${style.label} with that name already exists.`)
    }
  }

  function add(group) {
    const text = draft[group].trim()
    if (!text) return
    const recurring = group === 'fixed'
    const item = { id: crypto.randomUUID(), text, completed: false, createdAt: new Date().toISOString() }
    if (kind === 'studyTargets') item.planned = true
    void save(group, items => {
      if (recurring) checkFixedName(items, text)
      return [...items, item]
    }, recurring, () => setDraft(current => ({ ...current, [group]: '' })))
  }

  function toggle(group, key) {
    void save(group, items => items.map((item, index) => itemKey(item, index) === key ? { ...item, completed: !item.completed } : item))
  }

  function edit(group, key, text) {
    const recurring = group === 'fixed'
    void save(group, items => {
      if (recurring) checkFixedName(items, text, key)
      return items.map((item, index) => itemKey(item, index) === key ? { ...item, text } : item)
    }, recurring, () => setEditing(null))
  }

  function remove(group, key) {
    if (group === 'fixed' && !window.confirm(`Delete this repeating ${style.label} from today and future days?`)) return
    void save(group, items => items.filter((item, index) => itemKey(item, index) !== key), group === 'fixed')
  }

  const ready = loaded?.date === selectedDate
  const stats = ready ? checklistStats(loaded) : { total: 0, completed: 0, percentage: 0 }
  const disabled = !ready || saving

  return (
    <fieldset disabled={disabled} aria-labelledby={`${kind}-heading`} className={`min-w-0 rounded-2xl border-2 ${style.border} bg-white p-3 shadow-xl transition-all sm:p-6`}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
        <h2 id={`${kind}-heading`} className="flex items-center gap-2 text-base font-bold text-slate-800 sm:text-lg">
          <svg className={`h-5 w-5 shrink-0 sm:h-6 sm:w-6 ${style.iconColor}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={style.icon} />
          </svg>
          {style.title}
        </h2>
        <div className="flex items-center gap-2">
          {stats.total > 0 && <div className="flex items-center gap-2 text-xs sm:text-sm">
            <span className="font-semibold text-slate-600">{stats.completed}/{stats.total} <span className="font-normal text-slate-500">({stats.percentage}%)</span></span>
            <div className={`h-2 w-16 overflow-hidden rounded-full border ${style.border} bg-slate-200 sm:w-20`}>
              <div className={`h-full bg-gradient-to-r ${style.progress} transition-all`} style={{ width: `${stats.percentage}%` }} />
            </div>
          </div>}
          <ManageButton active={managing} label={`${style.label}s`} disabled={disabled} onClick={() => { setManaging(value => !value); setEditing(null) }} />
        </div>
      </header>
      {error && <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p>}
      {!ready ? (
        !error && <div role="status" className="animate-pulse space-y-2" aria-label={`Loading ${style.label}s`}>
          <div className="h-8 rounded-lg bg-slate-100" /><div className="h-8 rounded-lg bg-slate-100" />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {['fixed', 'custom'].map(group => {
            const recurring = group === 'fixed'
            const title = recurring ? 'Fixed' : 'Custom'
            const label = `${group} ${style.label}`
            const editable = managing && (!recurring || today)
            const items = loaded[group]
            return (
              <section key={group} aria-labelledby={`${kind}-${group}-heading`} className="min-w-0 space-y-2">
                <h3 id={`${kind}-${group}-heading`} className="text-sm font-semibold text-slate-700">{title} {style.label}s <span className="ml-1 text-xs font-normal text-slate-500">· {recurring ? 'Every day' : 'This day'}</span></h3>
                {recurring && managing && !today && <p className="text-xs text-slate-500">Open today's dashboard to change the repeating list.</p>}
                {(!recurring || editable) && <form onSubmit={event => { event.preventDefault(); add(group) }} className={`flex gap-2 rounded-xl border-2 bg-gradient-to-br p-2 ${style.panel}`}>
                  <input aria-label={`Add ${label}`} value={draft[group]} onChange={event => setDraft(current => ({ ...current, [group]: event.target.value }))}
                    placeholder={`Add ${label}...`} className={`min-w-0 flex-1 rounded-lg border-2 px-3 py-2 text-sm focus:outline-none focus:ring-2 ${style.input}`} />
                  <button type="submit" aria-label={`Save new ${label}`} disabled={disabled || !draft[group].trim()}
                    className={`min-h-10 rounded-lg bg-gradient-to-r px-3 text-sm font-semibold text-white shadow-sm disabled:opacity-50 ${style.button}`}>Add</button>
                </form>}
                {items.length === 0 && <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
                  {recurring ? (today && !managing ? `Select Manage to add fixed ${style.label}s.` : `No fixed ${style.label}s for this day.`) : `No custom ${style.label}s for this day.`}
                </p>}
                <div className="max-h-[50vh] space-y-2 overflow-y-auto sm:max-h-72">
                  {items.map((item, index) => {
                    const key = itemKey(item, index)
                    return (
                      <div key={key} className={`flex min-w-0 items-center gap-2 rounded-xl border-2 p-2 shadow-sm transition-all sm:gap-3 sm:p-3 ${item.completed ? 'border-emerald-300 bg-emerald-50' : `bg-white ${style.row}`}`}>
                        <button type="button" aria-pressed={Boolean(item.completed)} aria-label={`${item.completed ? 'Mark incomplete: ' : 'Complete: '}${item.text}`} onClick={() => toggle(group, key)}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 shadow-sm transition-all active:scale-95 sm:h-8 sm:w-8 ${item.completed ? 'border-emerald-500 bg-emerald-500' : style.check}`}>
                          {item.completed && <svg className="h-5 w-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                        </button>
                        {editable && editing?.group === group && editing.key === key ? (
                          <ListItemEditor label={label} value={editing.text} onChange={text => setEditing(current => ({ ...current, text }))}
                            disabled={disabled} onSave={text => edit(group, key, text)} onCancel={() => setEditing(null)} />
                        ) : <>
                          <span className={`min-w-0 flex-1 break-words text-sm font-medium ${item.completed ? 'text-slate-500 line-through' : 'text-slate-700'}`}>{item.text}</span>
                          {editable && <ListItemActions label={label} text={item.text} disabled={disabled}
                            onEdit={() => setEditing({ group, key, text: item.text })} onDelete={() => remove(group, key)} />}
                        </>}
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}
      {stats.total > 0 && <p className={`mt-3 rounded-xl border px-3 py-2 text-xs font-medium sm:mt-4 sm:text-sm ${stats.completed === stats.total ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
        {stats.completed === stats.total ? `All ${style.label}s completed!` : `${stats.total - stats.completed} ${style.label}${stats.total - stats.completed === 1 ? '' : 's'} remaining.`}
      </p>}
    </fieldset>
  )
}
