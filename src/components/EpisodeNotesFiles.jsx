import { useEffect, useRef, useState } from 'react'
import ModalDialog from './ModalDialog.jsx'
import { useAppBackHandler } from '../utils/backNavigation.js'
import { episodeLibrary, formatLibrarySize, hasNativeLibrary } from '../utils/episodeLibrary.js'

export const libraryButton = 'min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50'
const primary = 'min-h-11 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50'

export default function EpisodeNotesFiles({ target, onClose, allowDeleteFolder = false }) {
  const picker = useRef(null)
  const [record, setRecord] = useState(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [rename, setRename] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const dirty = record && note !== record.note

  useEffect(() => {
    let active = true
    episodeLibrary.read(target).then(next => {
      if (active) { setRecord(next); setNote(next.note) }
    }).catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [target])

  function close() {
    if (busy) return
    if (confirmation) setConfirmation(null)
    else if (dirty) setConfirmation('discard')
    else onClose()
  }
  useAppBackHandler(() => { close(); return true }, true, 45)

  async function run(label, action) {
    setBusy(label)
    setMessage('')
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(failure.message || 'Could not save the change.')
    } finally { setBusy('') }
  }

  function addFiles(event) {
    const files = Array.from(event.target.files)
    event.target.value = ''
    if (files.length) void run('Adding files…', async () => {
      try {
        setRecord(await episodeLibrary.addFiles(target, files))
        setMessage(files.length === 1 ? 'File added.' : `${files.length} files added.`)
      } catch (failure) {
        setRecord(await episodeLibrary.read(target))
        throw failure
      }
    })
  }

  return (
    <ModalDialog open onClose={close} labelledBy="episode-library-title">
      <section className="mx-auto max-w-2xl space-y-5 rounded-2xl bg-white p-4 text-slate-900 shadow-xl sm:p-6">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words text-sm text-slate-600">{target.context}</p>
            <h2 id="episode-library-title" className="break-words text-xl font-bold">{target.title}</h2>
          </div>
          <button type="button" className={libraryButton} disabled={Boolean(busy)} onClick={close}>Close</button>
        </header>
        {record && <>
          <form onSubmit={event => {
            event.preventDefault()
            if (dirty) void run('Saving note…', async () => {
              setRecord(await episodeLibrary.saveNote(target, note))
              setMessage('Note saved.')
            })
          }} className="space-y-2">
            <label htmlFor="episode-note" className="block font-bold">Notes</label>
            <textarea id="episode-note" value={note} onChange={event => setNote(event.target.value)} rows={6}
              maxLength={200000} disabled={Boolean(busy)} placeholder="Add notes for this episode"
              className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm leading-6 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600" />
            <button type="submit" className={primary} disabled={Boolean(busy) || !dirty}>Save note</button>
          </form>
          <section className="space-y-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">Files</h3>
              <input type="file" hidden multiple ref={picker} onChange={addFiles} />
              <button type="button" className={libraryButton} disabled={Boolean(busy)} onClick={() => picker.current.click()}>Add files</button>
            </div>
            {record.files.length === 0 ? <p className="text-sm text-slate-600">No files in this folder yet.</p> : (
              <ul className="space-y-2">
                {record.files.map(file => (
                  <li key={file.id} className="rounded-xl border border-slate-200 p-3">
                    {rename?.id === file.id ? (
                      <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
                        event.preventDefault()
                        void run('Renaming file…', async () => {
                          setRecord(await episodeLibrary.rename(target, file.id, rename.name))
                          setRename(null)
                          setMessage('File renamed.')
                        })
                      }}>
                        <label className="min-w-0 flex-1 text-sm font-medium">File name
                          <input autoFocus value={rename.name} onChange={event => setRename({ ...rename, name: event.target.value })}
                            maxLength={150} className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2" />
                        </label>
                        <button type="button" className={libraryButton} disabled={Boolean(busy)} onClick={() => setRename(null)}>Cancel</button>
                        <button type="submit" className={primary} disabled={Boolean(busy) || !rename.name.trim()}>Save name</button>
                      </form>
                    ) : <>
                      <p className="break-words text-sm font-semibold">{file.name}</p>
                      <p className="text-xs text-slate-600">{formatLibrarySize(file.size)}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {hasNativeLibrary && <button type="button" className={libraryButton} disabled={Boolean(busy)}
                          onClick={() => void run('Opening file…', () => episodeLibrary.open(target.id, file))}>Open</button>}
                        <button type="button" className={libraryButton} disabled={Boolean(busy)}
                          onClick={() => void run('Saving a copy…', async () => {
                            if ((await episodeLibrary.saveCopy(target.id, file)).saved) setMessage('File copy saved.')
                          })}>Save a copy</button>
                        <button type="button" className={libraryButton} disabled={Boolean(busy)}
                          onClick={() => setRename({ id: file.id, name: file.name })}>Rename</button>
                        <button type="button" className={`${libraryButton} text-rose-700`} disabled={Boolean(busy)}
                          onClick={() => setConfirmation(file)}>Delete file</button>
                      </div>
                    </>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {allowDeleteFolder && <button type="button" className={`${libraryButton} text-rose-700`}
            disabled={Boolean(busy)} onClick={() => setConfirmation('folder')}>Delete saved folder</button>}
        </>}
        {confirmation && <section className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3">
          <p className="break-words text-sm font-semibold">
            {confirmation === 'discard' ? 'Discard unsaved note changes?'
              : confirmation === 'folder' ? 'Permanently delete the notes and files in this folder?'
                : `Permanently delete "${confirmation.name}"?`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={libraryButton} disabled={Boolean(busy)} onClick={() => setConfirmation(null)}>Cancel</button>
            <button type="button" className="min-h-11 rounded-lg bg-rose-700 px-3 text-sm font-semibold text-white disabled:opacity-50"
              disabled={Boolean(busy)} onClick={() => {
                if (confirmation === 'discard') onClose()
                else if (confirmation === 'folder') void run('Deleting folder…', async () => {
                  await episodeLibrary.retire([target.id], true)
                  onClose()
                })
                else void run('Deleting file…', async () => {
                  setRecord(await episodeLibrary.removeFile(target, confirmation.id))
                  setConfirmation(null)
                  setMessage('File deleted.')
                })
              }}>{confirmation === 'discard' ? 'Discard edits' : 'Confirm delete'}</button>
          </div>
        </section>}
        {(busy || message) && <p role="status" className="text-sm text-slate-700">{busy || message}</p>}
        {!record && !error && <p role="status" className="text-sm text-slate-700">Opening folder…</p>}
        {error && <p role="alert" className="break-words text-sm text-rose-700">{error}</p>}
      </section>
    </ModalDialog>
  )
}
