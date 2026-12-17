import { useEffect, useState } from 'react'
import storage from '../utils/fileStorage.js'
import { formatDisplayDate } from '../utils/dateUtils.js'
import { emit, EVENTS } from '../utils/events.js'
import { useAppBackHandler } from '../utils/backNavigation.js'
import NoteSecurityDialog from '../features/notes/NoteSecurityDialog.jsx'
import { createNoteProtection, openNote, readNoteRecord, readNoteSecurity, writeNote } from '../features/notes/notesVault.js'
import ModalDialog from './ModalDialog.jsx'

export default function NoteDetailModal({ date, onClose }) {
  const [note, setNote] = useState('')
  const [savedNote, setSavedNote] = useState('')
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [security, setSecurity] = useState(null)
  const [protectedNote, setProtectedNote] = useState(false)
  const [key, setKey] = useState(null)
  const [prompt, setPrompt] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    storage.getAll().then(data => {
      if (!active) return
      const current = readNoteRecord(data, date)
      setSecurity(readNoteSecurity(data))
      setProtectedNote(current.locked)
      if (current.locked) setPrompt('read')
      else { setNote(current.text); setSavedNote(current.text) }
    }).catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [date])

  function close() {
    if (saving) return
    if (confirmDiscard) setConfirmDiscard(false)
    else if (note !== savedNote) setConfirmDiscard(true)
    else onClose()
  }
  useAppBackHandler(() => { close(); return true }, true, 20)

  async function save(encryptionKey, done) {
    setSaving(true)
    setError('')
    try {
      await writeNote(date, note, encryptionKey)
      setSavedNote(note)
      emit(EVENTS.NOTES_UPDATED, { date })
      done()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setSaving(false)
    }
  }

  async function onAuthenticated(result) {
    setSaving(true)
    setError('')
    try {
      const text = prompt === 'read' ? await openNote(date, result.key) : note
      if (prompt === 'protect') await writeNote(date, text, result.key)
      if (prompt !== 'read') emit(EVENTS.NOTES_UPDATED, { date })
      emit(EVENTS.MASTER_PASSWORD_UPDATED)
      setSecurity(readNoteSecurity(await storage.getAll()))
      setNote(text)
      setSavedNote(text)
      setKey(result.key)
      setProtectedNote(true)
      setPrompt(null)
    } catch (failure) {
      setError(failure.message)
      if (prompt !== 'read') setPrompt(null)
    } finally {
      setSaving(false)
    }
  }

  function toggleProtection() {
    if (protectedNote) {
      void save(null, () => setProtectedNote(false))
    } else if (note.trim()) {
      if (key) void save(key, () => setProtectedNote(true))
      else setPrompt(security.configured ? 'protect' : 'create')
    } else {
      setError('Enter some text before protecting this note.')
    }
  }

  if (prompt) {
    return <NoteSecurityDialog initialMode={prompt === 'create' ? 'create' : 'unlock'} security={security}
        onCreate={(password, hint) => createNoteProtection(date, note, password, hint)}
        onFinish={onAuthenticated} externalError={error}
        onClose={() => prompt === 'read' ? close() : setPrompt(null)} />
  }

  return (
    <ModalDialog open onClose={close} labelledBy="note-title">
      <section className="mx-auto max-w-2xl space-y-4 rounded-2xl bg-white p-4 shadow-xl sm:p-6">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold" id="note-title">Note for {formatDisplayDate(date)}</h2>
          <button type="button" className="btn-secondary" onClick={toggleProtection} disabled={saving || !security}>
            {protectedNote ? 'Remove this note’s lock' : 'Protect note'}
          </button>
        </header>
        <label className="block text-sm font-medium">Daily note
          <textarea value={note} onChange={event => setNote(event.target.value)} disabled={!security || saving}
            placeholder="Write your notes here..." className="input-field mt-1 min-h-48 resize-y" />
        </label>
        {protectedNote && <p className="text-sm text-slate-600">This note is encrypted when saved.</p>}
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        {confirmDiscard && <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-semibold">Discard your unsaved changes?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => setConfirmDiscard(false)}>Keep editing</button>
            <button type="button" className="btn-secondary" onClick={onClose}>Discard changes</button>
          </div>
        </div>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={saving} onClick={close}>Back to Calendar</button>
          <button type="button" className="btn-primary" disabled={!security || saving}
            onClick={() => void save(protectedNote ? key : null, onClose)}>Save</button>
        </div>
      </section>
    </ModalDialog>
  )
}
