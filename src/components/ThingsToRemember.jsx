import { useEffect, useState } from 'react'
import { ListItemActions, ManageButton } from './ListManageActions.jsx'
import storage from '../utils/fileStorage.js'

const textField = 'min-w-0 w-full resize-y rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500'
const primaryButton = 'min-h-11 shrink-0 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50'
const secondaryButton = 'min-h-11 rounded-lg px-3 text-sm font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-50'

export default function ThingsToRemember() {
  const [items, setItems] = useState(null)
  const [newText, setNewText] = useState('')
  const [editing, setEditing] = useState(null)
  const [managing, setManaging] = useState(false)
  const [completedId, setCompletedId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let active = true
    storage.getRememberItems()
      .then(result => { if (active) setItems(result) })
      .catch(() => { if (active) setError('Could not open Things to Remember.') })
    return () => { active = false }
  }, [loadAttempt])

  async function save(change, { onSuccess, completing = null } = {}) {
    if (saving) return
    setSaving(true)
    setCompletedId(completing)
    setError('')
    try {
      const updated = await storage.updateRememberItems(change)
      if (completing) await new Promise(resolve => setTimeout(resolve, 500))
      setItems(updated)
      onSuccess?.()
    } catch {
      setError('Could not save the change. Try again.')
    } finally {
      setCompletedId(null)
      setSaving(false)
    }
  }

  function addItem(event) {
    event.preventDefault()
    const text = newText.trim()
    if (!text) return
    const item = { id: crypto.randomUUID(), text }
    void save(current => [...current, item], { onSuccess: () => setNewText('') })
  }

  function editItem(event) {
    event.preventDefault()
    const text = editing.text.trim()
    if (!text) return
    const id = editing.id
    void save(current => current.map(item => item.id === id ? { ...item, text } : item), {
      onSuccess: () => setEditing(null)
    })
  }

  function removeItem(id, complete = false) {
    void save(current => current.filter(item => item.id !== id), { completing: complete ? id : null })
  }

  return (
    <section aria-labelledby="remember-title" className="rounded-2xl border-2 border-violet-200 bg-white p-3 shadow-lg sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
      <h2 id="remember-title" className="flex items-center gap-2 text-base font-bold text-slate-800 sm:text-lg">
        <svg aria-hidden="true" className="h-5 w-5 text-violet-600 sm:h-6 sm:w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4V5Z" />
        </svg>
        Things to Remember
      </h2>
      {items && <ManageButton active={managing} label="things to remember" disabled={saving} onClick={() => {
        setManaging(!managing)
        setEditing(null)
      }} />}
      </div>
      {items && (
        <>
          <form onSubmit={addItem} className="mb-3 rounded-xl bg-violet-50 p-3">
            <label htmlFor="remember-new" className="mb-1 block text-sm font-medium text-slate-700">New item</label>
            <div className="flex flex-wrap items-end justify-end gap-2 sm:flex-nowrap">
              <textarea id="remember-new" value={newText} onChange={event => setNewText(event.target.value)}
                disabled={saving} rows={2} placeholder="Buy groceries, call someone, or save a note…" className={textField} />
              <button type="submit" disabled={saving || !newText.trim()} className={primaryButton}>Add item</button>
            </div>
          </form>
          {items.length === 0 ? <p className="py-2 text-sm text-slate-600">Nothing saved yet.</p> : (
            <ul className="space-y-2">
              {items.map(item => (
                <li key={item.id} className="rounded-xl border border-slate-200 p-3">
                  {editing?.id === item.id ? (
                    <form onSubmit={editItem} className="space-y-2">
                      <label className="block text-sm font-medium text-slate-700">
                        Edit item
                        <textarea autoFocus value={editing.text}
                          onChange={event => setEditing({ ...editing, text: event.target.value })}
                          disabled={saving} rows={2} className={textField + ' mt-1'} />
                      </label>
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setEditing(null)} disabled={saving} className={secondaryButton}>Cancel</button>
                        <button type="submit" disabled={saving || !editing.text.trim()} className={primaryButton}>Save</button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <div className="flex min-w-0 flex-1 items-start">
                        <label className="relative grid h-11 w-11 shrink-0 cursor-pointer place-items-center">
                          <input type="checkbox" checked={completedId === item.id} disabled={saving}
                            aria-label={'Complete item: ' + item.text}
                            onChange={() => removeItem(item.id, true)}
                            className="peer h-6 w-6 appearance-none rounded-md border-2 border-violet-300 bg-white checked:border-emerald-600 checked:bg-emerald-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600" />
                          <svg aria-hidden="true" className="pointer-events-none absolute hidden h-4 w-4 text-white peer-checked:block"
                            viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 4 4L19 6" />
                          </svg>
                        </label>
                        <p className={`min-w-0 whitespace-pre-wrap break-words py-2 text-sm leading-6 ${completedId === item.id ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{item.text}</p>
                      </div>
                      {managing && <ListItemActions label="item" text={item.text} disabled={saving}
                        onEdit={() => setEditing(item)} onDelete={() => removeItem(item.id)} />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="mt-2 text-sm text-rose-700" role="alert">{error}</p>}
      {!items && error && <button type="button" className={secondaryButton} onClick={() => {
        setError('')
        setLoadAttempt(loadAttempt + 1)
      }}>Retry</button>}
    </section>
  )
}
