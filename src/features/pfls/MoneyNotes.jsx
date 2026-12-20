import { useState } from 'react'
import { ListItemActions, ManageButton } from '../../components/ListManageActions.jsx'
import { moneyId } from './moneyHistory.js'
import { changeMoneyNote, moneyNoteTitle } from './moneyNotes.js'

const input = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-indigo-700 focus:outline-indigo-700'
const primary = 'min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50'
const secondary = 'min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-50 disabled:opacity-50'
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export default function MoneyNotes({ data, onSave, busy }) {
  const [editor, setEditor] = useState(null)
  const [managing, setManaging] = useState(false)
  const [query, setQuery] = useState('')
  const [undo, setUndo] = useState(null)
  const [error, setError] = useState('')
  const notes = data.moneyNotes ?? []
  const search = query.trim().toLowerCase()
  const visible = notes.filter(note => `${note.title}\n${note.text}`.toLowerCase().includes(search))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const editing = Boolean(editor)

  async function save(action, note) {
    setError('')
    await onSave(changeMoneyNote(data, action, note))
  }

  async function remove(note) {
    try {
      await save('delete-money-note', note)
      setUndo(note)
    } catch (failure) {
      setError(failure.message || 'Could not delete the money note.')
    }
  }

  async function restore() {
    try {
      await save('restore-money-note', undo)
      setUndo(null)
    } catch (failure) {
      setError(failure.message || 'Could not restore the money note.')
    }
  }

  function openNew() {
    setQuery('')
    setEditor({ id: null, append: false })
  }

  async function saveEditor(note) {
    await save(editor.id ? 'edit-money-note' : 'add-money-note', note)
    setEditor(null)
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="money-notebook">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="money-notebook" className="text-xl font-bold">Money notes</h2>
          <p className="mt-1 text-sm text-slate-600">Keep a record of amounts given, extra payments, and anything else about money.</p>
        </div>
        <div className="flex items-center gap-2">
          {notes.length > 0 && <ManageButton active={managing} label="money notes" disabled={busy || editing}
            onClick={() => setManaging(value => !value)} />}
          <button type="button" className={primary} disabled={busy || editing} onClick={openNew}>+ New note</button>
        </div>
      </header>

      {editor && editor.id === null && <MoneyNoteForm busy={busy} onSave={saveEditor} onCancel={() => setEditor(null)} />}
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
      {undo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 text-sm text-emerald-900">
          <p role="status" className="py-2">Money note deleted.</p>
          <button type="button" className={secondary} disabled={busy || editing} onClick={restore}>Undo</button>
        </div>
      )}

      {notes.length > 0 && <label className="block text-sm font-semibold text-slate-700">Search notes
        <input className={input} type="search" value={query} disabled={editing} onChange={event => setQuery(event.target.value)} placeholder="Find a name or amount" />
      </label>}
      <ul className="space-y-3">
        {visible.map(note => {
          const active = editor?.id === note.id
          return (
            <li key={note.id} className="min-w-0 rounded-xl border border-slate-200 p-3 sm:p-4">
              {active && !editor.append ? (
                <MoneyNoteForm item={note} busy={busy} onSave={saveEditor} onCancel={() => setEditor(null)} />
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words font-semibold text-slate-900">{moneyNoteTitle(note)}</h3>
                      <p className="mt-1 text-xs text-slate-500">Updated {dateTime.format(new Date(note.updatedAt))}</p>
                    </div>
                    {managing && <ListItemActions text={moneyNoteTitle(note)} label="money note" disabled={busy || editing}
                      onEdit={() => setEditor({ id: note.id, append: false })} onDelete={() => remove(note)} />}
                  </div>
                  <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">{note.text}</p>
                  {active ? (
                    <MoneyNoteForm item={note} append busy={busy} onSave={saveEditor} onCancel={() => setEditor(null)} />
                  ) : (
                    <button type="button" className={`${secondary} -ml-3 mt-1`} disabled={busy || editing}
                      aria-label={'Add update to ' + moneyNoteTitle(note)} onClick={() => setEditor({ id: note.id, append: true })}>+ Add update</button>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
      {!visible.length && !editor && <p className="py-3 text-sm text-slate-600">{notes.length ? 'No notes match your search.' : 'No money notes yet. Select New note to get started.'}</p>}
    </section>
  )
}

function MoneyNoteForm({ item, append = false, busy, onSave, onCancel }) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [text, setText] = useState(append ? '' : item?.text ?? '')
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy || !text.trim()) return
    setError('')
    try {
      await onSave({ id: item?.id || moneyId(), title: title.trim(), text: append ? `${item.text}\n${text.trim()}` : text.trim() })
    } catch (failure) {
      setError(failure.message || 'Could not save the money note.')
    }
  }

  return (
    <form onSubmit={submit} aria-label={append ? 'Add money note update' : item ? 'Edit money note' : 'New money note'}
      className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3 sm:p-4">
      {!append && <label className="block text-sm font-semibold">Title (optional)
        <input className={input} value={title} disabled={busy} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Money given to Ravi" />
      </label>}
      <label className="block text-sm font-semibold">{append ? 'New update' : 'Note'}
        <textarea className={`${input} resize-y`} rows={append ? 3 : 5} value={text} disabled={busy} required
          onChange={event => setText(event.target.value)} placeholder={append ? 'e.g. Gave ₹500 extra today' : 'e.g. Gave ₹2,000 for books. Add further details here.'} />
      </label>
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary} disabled={busy || !text.trim()}>{append ? 'Save update' : 'Save note'}</button>
        <button type="button" className={secondary} disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
