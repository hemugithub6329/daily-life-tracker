import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import ModalDialog from './ModalDialog.jsx'
import LibraryStorageSettings from './LibraryStorageSettings.jsx'
import storage, { recoveryBackup } from '../utils/fileStorage.js'
import { makeBackup, readBackup } from '../utils/backupFormat.mjs'
import { backupAlarms, defaultAlarms, prepareRestoredAlarms, useClockAlarms } from '../features/alarms/ClockAlarmsProvider.jsx'
import { useAppBackHandler } from '../utils/backNavigation.js'
import WalkthroughDialog, { walkthroughDuration } from '../features/walkthrough/WalkthroughDialog.jsx'

const button = 'min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50'

async function shareBackup(backup) {
  if (Capacitor.getPlatform() !== 'android') return storage.exportData(backup)
  const path = `backups/daily-tracker-${backup.createdAt.slice(0, 10)}.json`
  const { uri } = await Filesystem.writeFile({
    path, directory: Directory.Cache, data: JSON.stringify(backup), encoding: 'utf8', recursive: true
  })
  await Share.share({ files: [uri], dialogTitle: 'Save Daily Tracker backup' })
  return { success: true }
}

export default function TrackerSettings({ onClose, onAppLimits }) {
  const clock = useClockAlarms()
  const input = useRef(null)
  const [pending, setPending] = useState(null)
  const [recovery, setRecovery] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [showWalkthrough, setShowWalkthrough] = useState(false)

  function close() {
    if (busy) return
    if (pending) setPending(null)
    else onClose()
  }

  useAppBackHandler(() => { close(); return true }, true, 25)
  useEffect(() => {
    let active = true
    recoveryBackup().then(copy => { if (active) setRecovery(copy) })
      .catch(() => { if (active) setError('The local recovery copy could not be read.') })
    return () => { active = false }
  }, [])

  const snapshot = async () => makeBackup(await storage.getAll(), await backupAlarms(clock.state.alarms))

  async function run(action) {
    setBusy(true)
    setError('')
    setMessage('')
    try { await action() } catch (failure) {
      setError(failure.message || 'The device could not complete this operation.')
    } finally {
      setBusy(false)
    }
  }

  function pickFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) void run(async () => {
      const backup = readBackup(await file.text())
      setPending({ kind: 'import', backup, name: file.name })
    })
  }

  async function apply() {
    const before = await snapshot()
    await recoveryBackup(before)
    setRecovery(before)

    const data = pending.kind === 'reset' ? {} : pending.backup.data
    const alarms = pending.kind === 'reset' ? defaultAlarms()
      : pending.backup.clocks ? await prepareRestoredAlarms(pending.backup.clocks) : null
    if (await storage.replaceAll(data) !== true) throw new Error('The device could not save the restored records.')
    if (alarms && !clock.update(state => {
      const sounds = new Map(state.sounds.map(item => [item.sound, item]))
      for (const alarm of alarms) {
        if (alarm.soundName && !sounds.has(alarm.sound)) {
          sounds.set(alarm.sound, { sound: alarm.sound, soundName: alarm.soundName })
        }
      }
      return { ...state, alarms, sounds: [...sounds.values()], starterAlarmsAdded: true }
    })) {
      if (await storage.replaceAll(before.data) !== true) {
        throw new Error('Use Restore recovery copy to recover the previous records.')
      }
      throw new Error('The alarm settings could not be restored. Your previous records were recovered.')
    }
    window.location.reload()
  }

  return (
    <ModalDialog open onClose={close} labelledBy="tracker-settings-title">
      <section className="mx-auto max-w-xl space-y-5 rounded-2xl bg-white p-4 text-slate-900 shadow-xl sm:p-6">
        <header className="flex items-center justify-between gap-2">
          <h2 id="tracker-settings-title" className="text-xl font-bold">Settings</h2>
          <button type="button" className={button} onClick={close} disabled={busy}>Close</button>
        </header>
        {onAppLimits && <button type="button" className={button} disabled={busy} onClick={onAppLimits}>App Limits</button>}
        {!pending && (
          <section aria-labelledby="walkthrough-settings-title" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3">
            <div>
              <h3 id="walkthrough-settings-title" className="font-bold text-indigo-950">App walkthrough</h3>
              <p className="text-sm text-indigo-800">{walkthroughDuration()} · Narrated video</p>
            </div>
            <button type="button" disabled={busy} onClick={() => setShowWalkthrough(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-700 px-3 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
                <path d="M8 5.5v13l11-6.5-11-6.5Z" />
              </svg>
              Watch walkthrough
            </button>
          </section>
        )}
        {pending ? (
          <section className="space-y-3 rounded-xl border border-slate-200 p-4">
            <h3 className="font-bold">{pending.kind === 'reset' ? 'Reset records and saved alarms?' : 'Replace current records?'}</h3>
            {pending.name && <p className="break-all text-sm">{pending.name}</p>}
            <p className="text-sm text-slate-600">Daily Tracker will save a local recovery copy before replacing your records.</p>
            {pending.backup && !pending.backup.clocks && <p className="text-sm text-slate-600">This backup restores tracker and Money records. Your current alarms will stay in place.</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={busy} onClick={() => setPending(null)}>Cancel</button>
              <button type="button" disabled={busy} onClick={() => void run(apply)}
                className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Saving…' : pending.kind === 'reset' ? 'Reset records' : 'Restore backup'}
              </button>
            </div>
          </section>
        ) : (
          <section className="space-y-3">
            <h3 className="font-bold">Backups and recovery</h3>
            <p className="text-sm text-slate-600">A backup includes tracker records, Things to Remember, Money, saved alarms, and uploaded sounds used by those alarms. Running timers, snoozes, device ringtones, and Android App Limits are managed on each device.</p>
            <input ref={input} type="file" hidden accept=".json,application/json" onChange={pickFile} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
                if ((await shareBackup(await snapshot())).success) setMessage('Backup ready.')
              })}>Export backup</button>
              <button type="button" className={button} disabled={busy} onClick={() => input.current.click()}>Import backup</button>
              {recovery && (
                <button type="button" className={button} disabled={busy} onClick={() => {
                  try { setPending({ kind: 'recovery', backup: readBackup(JSON.stringify(recovery)) }) }
                  catch (failure) { setError(failure.message) }
                }}>Restore recovery copy</button>
              )}
            </div>
            <button type="button" className={`${button} text-rose-700`} disabled={busy}
              onClick={() => setPending({ kind: 'reset' })}>Reset records</button>
          </section>
        )}
        {!pending && <LibraryStorageSettings busy={busy} run={run} report={setMessage} />}
        {busy && !pending && <p role="status" className="text-sm text-slate-700">Working…</p>}
        {error && <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>}
        {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
        {showWalkthrough && <WalkthroughDialog onClose={() => setShowWalkthrough(false)} />}
      </section>
    </ModalDialog>
  )
}
