import { useState } from 'react'
import ModalDialog from '../../components/ModalDialog.jsx'
import PatternLock from '../../components/PatternLock.jsx'
import { useAppBackHandler } from '../../utils/backNavigation.js'
import { changeNotesPassword, removeNotesPassword, unlockNotes } from './notesVault.js'

export default function NoteSecurityDialog({ initialMode, security, onCreate, onFinish, onClose, externalError = '' }) {
  const [mode, setMode] = useState(initialMode)
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pattern, setPattern] = useState([])
  const [hint, setHint] = useState(security.hint)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const wantsPassword = ['create', 'change', 'recover'].includes(mode)
  const patternMode = mode === 'recover' && security.legacyPattern
  const title = {
    create: 'Protect note', unlock: 'Unlock notes', change: 'Change notes password',
    recover: 'Recover notes password', remove: 'Remove notes password'
  }[mode]

  const close = () => {
    if (busy) return
    if (saved) onFinish(saved)
    else onClose()
  }
  useAppBackHandler(() => { close(); return true }, true, 45)

  function go(next) {
    setMode(next)
    setCurrent('')
    setPassword('')
    setConfirm('')
    setPattern([])
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (wantsPassword && (password.trim().length < 8 || password !== confirm)) {
      setError('Enter matching passwords with at least eight characters.')
      return
    }
    if (patternMode && pattern.length < 4) {
      setError('Draw the recovery pattern you previously set.')
      return
    }
    setBusy(true)
    setError('')
    try {
      let result
      if (mode === 'create') result = await onCreate(password, hint)
      else if (mode === 'unlock') result = await unlockNotes(current)
      else if (mode === 'remove') await removeNotesPassword(current)
      else result = await changeNotesPassword({
        current: patternMode ? pattern.join(',') : current, password, hint, recovery: mode === 'recover'
      })
      if (result?.recoveryCode) setSaved(result)
      else await onFinish(result)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalDialog open onClose={close} labelledBy="note-security-title">
      <section className="mx-auto max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="note-security-title" className="mb-4 text-xl font-bold">{saved ? 'Save your recovery code' : title}</h2>
        {saved ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">Keep this code somewhere safe. It can unlock your protected notes if you forget the password.</p>
            <code className="block select-all break-all rounded-lg bg-slate-100 p-3 font-semibold">{saved.recoveryCode}</code>
            <button type="button" onClick={() => onFinish(saved)} className="btn-primary w-full">Done</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {mode === 'unlock' && security.hint && <p className="text-sm text-slate-700">Hint: {security.hint}</p>}
            {mode === 'remove' && <p className="text-sm text-slate-700">This will unlock all protected notes and save their text in the tracker.</p>}
            {patternMode && <PatternLock value={pattern} onChange={setPattern} label="Existing recovery pattern" />}
            {mode !== 'create' && !patternMode && (
              <label className="block text-sm font-semibold">
                {mode === 'recover' ? 'Recovery code' : 'Current notes password'}
                <input required value={current} onChange={event => setCurrent(event.target.value)} className="input-field mt-1"
                  type={mode === 'recover' ? 'text' : 'password'} autoComplete={mode === 'recover' ? 'off' : 'current-password'} />
              </label>
            )}
            {wantsPassword && <>
              <label className="block text-sm font-semibold">New password
                <input required type="password" autoComplete="new-password" minLength={8}
                  value={password} onChange={event => setPassword(event.target.value)} className="input-field mt-1" />
              </label>
              <label className="block text-sm font-semibold">Confirm password
                <input required type="password" autoComplete="new-password"
                  value={confirm} onChange={event => setConfirm(event.target.value)} className="input-field mt-1" />
              </label>
              <label className="block text-sm font-semibold">Hint (optional)
                <input value={hint} onChange={event => setHint(event.target.value)} className="input-field mt-1" />
              </label>
            </>}
            {(error || externalError) && <p role="alert" className="text-sm text-rose-700">{error || externalError}</p>}
            {['unlock', 'change'].includes(mode) && (security.recoveryCode || security.legacyPattern) &&
              <button type="button" disabled={busy} className="block text-sm font-semibold text-indigo-700" onClick={() => go('recover')}>Forgot password?</button>}
            {mode === 'change' &&
              <button type="button" disabled={busy} className="block text-sm font-semibold text-rose-700" onClick={() => go('remove')}>Remove protection</button>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" disabled={busy} onClick={close}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : mode === 'unlock' ? 'Unlock' : 'Save'}</button>
            </div>
          </form>
        )}
      </section>
    </ModalDialog>
  )
}
