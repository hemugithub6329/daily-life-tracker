import { useEffect, useRef, useState } from 'react'
import EpisodeNotesFiles, { libraryButton } from './EpisodeNotesFiles.jsx'
import ModalDialog from './ModalDialog.jsx'
import { useAppBackHandler } from '../utils/backNavigation.js'
import { episodeLibrary, formatLibrarySize, hasNativeLibrary } from '../utils/episodeLibrary.js'

const onWindows = Boolean(window.electronAPI?.episodeStorage)
const setupKey = 'daily-tracker-storage-seen'
export const needsStorageSetup = () => hasNativeLibrary && localStorage.getItem(setupKey) !== '1'

function Locations({ info }) {
  return (
    <dl className="space-y-2 text-sm">
      <div>
        <dt className="font-semibold">Tracker records</dt>
        <dd className="break-all text-slate-600">{info.records}</dd>
      </div>
      <div>
        <dt className="font-semibold">Episode attachments</dt>
        <dd className="break-all text-slate-600">{info.path}</dd>
      </div>
    </dl>
  )
}

export function StorageSetup({ onClose }) {
  const [info, setInfo] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    episodeLibrary.info().then(setInfo).catch(failure => setError(failure.message))
  }, [])

  function close() {
    if (busy) return
    localStorage.setItem(setupKey, '1')
    onClose()
  }
  useAppBackHandler(() => { close(); return true }, true, 30)

  return (
    <ModalDialog open onClose={close} labelledBy="storage-setup-title">
      <section className="mx-auto max-w-lg space-y-4 rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
        <h2 id="storage-setup-title" className="text-xl font-bold">Choose where Daily Tracker saves your data</h2>
        {info && <Locations info={info} />}
        <p className="text-sm text-slate-600">
          {onWindows ? 'Choose a parent folder to copy your tracker records and episode folders there.'
            : 'You can choose a device folder for episode attachments. Tracker records and episode notes use internal app storage.'}
          {' '}You can change the location later in Settings.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={libraryButton} disabled={busy || !info} onClick={async () => {
            setBusy(true)
            setError('')
            try {
              const next = await episodeLibrary.chooseLocation()
              if (!next.canceled) setInfo(next)
            } catch (failure) { setError(failure.message) }
            finally { setBusy(false) }
          }}>Choose folder</button>
          <button type="button" disabled={busy} onClick={close}
            className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
            {info ? 'Use this location' : 'Continue'}
          </button>
        </div>
        {busy && <p role="status" className="text-sm">Preparing and verifying storage…</p>}
        {error && <p role="alert" className="break-words text-sm text-rose-700">{error}</p>}
      </section>
    </ModalDialog>
  )
}

export default function LibraryStorageSettings({ busy, run, report }) {
  const input = useRef(null)
  const [info, setInfo] = useState(null)
  const [folders, setFolders] = useState(null)
  const [showFolders, setShowFolders] = useState(false)
  const [selected, setSelected] = useState(null)
  const [pendingImport, setPendingImport] = useState(null)
  const [loadError, setLoadError] = useState('')

  async function refresh() {
    setLoadError('')
    try {
      const [location, records] = await Promise.all([episodeLibrary.info(), episodeLibrary.folders()])
      setInfo(location)
      setFolders(records)
    } catch (error) { setLoadError(error.message) }
  }
  useEffect(() => { void refresh() }, [])

  const bytes = folders?.reduce((total, folder) =>
    total + new TextEncoder().encode(folder.note).length + folder.files.reduce((sum, file) => sum + file.size, 0), 0)
  const sorted = folders ? [...folders].sort((a, b) => Number(b.archived) - Number(a.archived) || a.title.localeCompare(b.title)) : []

  return (
    <section className="space-y-3 border-t border-slate-200 pt-4">
      <h3 className="font-bold">Storage and Episode Library</h3>
      {info && <Locations info={info} />}
      {folders && <p className="text-sm text-slate-600">{folders.length} saved {folders.length === 1 ? 'folder' : 'folders'} · {formatLibrarySize(bytes)} in notes and files</p>}
      {loadError && <p role="alert" className="break-words text-sm text-rose-700">{loadError}</p>}
      <div className="flex flex-wrap gap-2">
        {hasNativeLibrary && <button type="button" className={libraryButton} disabled={busy || !info}
          onClick={() => void run(async () => {
            const next = await episodeLibrary.chooseLocation()
            if (!next.canceled) {
              setInfo(next)
              report(next.reconnected ? 'Attachment folder reconnected.' :
                'Storage moved and verified. The previous copy is still available at the old location.')
            }
          })}>Change storage folder</button>}
        <button type="button" className={libraryButton} aria-expanded={showFolders} disabled={busy || !folders}
          onClick={() => setShowFolders(!showFolders)}>{showFolders ? 'Hide saved folders' : 'Browse saved folders'}</button>
        <button type="button" className={libraryButton} disabled={busy || !folders?.length}
          onClick={() => void run(async () => {
            if ((await episodeLibrary.export()).saved) report('Episode Library backup saved.')
          })}>Export Episode Library</button>
        <button type="button" className={libraryButton} disabled={busy} onClick={() => input.current.click()}>Import Episode Library</button>
        <input ref={input} type="file" hidden onChange={event => {
          setPendingImport(event.target.files?.[0] ?? null)
          event.target.value = ''
        }} />
      </div>
      <p className="text-sm text-slate-600">For device transfer, export both the tracker backup and the Episode Library. The library backup includes notes and attachments.</p>
      {pendingImport && <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <p className="break-words text-sm font-semibold">Import {pendingImport.name}?</p>
        <p className="text-sm text-slate-600">Existing notes and files stay in place. The import adds missing notes and files.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={libraryButton} disabled={busy} onClick={() => setPendingImport(null)}>Cancel</button>
          <button type="button" className={libraryButton} disabled={busy} onClick={() => void run(async () => {
            try {
              await episodeLibrary.import(pendingImport)
              setPendingImport(null)
              report('Episode Library imported.')
            } finally { await refresh() }
          })}>Import library backup</button>
        </div>
      </div>}
      {showFolders && <ul className="max-h-64 space-y-2 overflow-y-auto">
        {sorted.map(folder => <li key={folder.id}>
          <button type="button" className={`${libraryButton} w-full break-words text-left`} disabled={busy}
            onClick={() => setSelected(folder)}>
            <span className="block">{folder.title}{folder.archived && ' · Archived'}</span>
            <span className="block text-xs font-normal text-slate-600">{folder.context} · {folder.files.length} {folder.files.length === 1 ? 'file' : 'files'}</span>
          </button>
        </li>)}
      </ul>}
      {showFolders && sorted.length === 0 && <p className="text-sm text-slate-600">No saved folders yet.</p>}
      {selected && <EpisodeNotesFiles target={selected} allowDeleteFolder onClose={() => { setSelected(null); void refresh() }} />}
    </section>
  )
}
