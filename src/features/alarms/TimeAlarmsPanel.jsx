import { useState } from 'react'
import { android, defaultAlarmSound, makeId, pickAndroidAlarmSound, saveSound, tones, useClockAlarms } from './ClockAlarmsProvider.jsx'
import { formatDuration, nextAlarm } from './schedule.js'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const emptyAlarm = { label: '', time: '07:00', days: [], sound: defaultAlarmSound }
const inputClass = 'min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2'
const buttonClass = 'min-h-10 rounded-lg bg-slate-100 px-3 py-2 text-sm font-medium'
const primaryClass = 'min-h-10 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50'
const displayTime = at => new Date(at).toLocaleString([], {
  weekday: 'short', hour: 'numeric', minute: '2-digit'
})

function SoundPicker({ value, onChange, onBusy }) {
  const { state, update, play, audioBlocked } = useClockAlarms()
  const [uploadError, setUploadError] = useState('')
  function selectSound(sound) {
    if (Object.hasOwn(tones, sound.sound)) {
      onChange({ sound: sound.sound, soundName: '' })
      return
    }
    if (state.sounds.some(item => item.sound === sound.sound)
      || update(previous => ({ ...previous, sounds: [...previous.sounds, sound] }))) onChange(sound)
  }

  async function chooseDeviceSound() {
    setUploadError('')
    onBusy(true)
    try {
      const sound = await pickAndroidAlarmSound(value.sound)
      if (sound?.sound) selectSound(sound)
    } catch (error) {
      setUploadError(error.message || 'Could not open the Android sound picker.')
    } finally {
      onBusy(false)
    }
  }

  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setUploadError('')
    onBusy(true)
    try {
      const url = URL.createObjectURL(file)
      try {
        const sample = new Audio(url)
        await new Promise((resolve, reject) => {
          sample.onloadedmetadata = resolve
          sample.onerror = () => reject(new Error('Choose a supported audio file, such as MP3 or WAV.'))
        })
      } finally {
        URL.revokeObjectURL(url)
      }
      selectSound(await saveSound(file))
    } catch (error) {
      setUploadError(error.message || 'Could not save your sound.')
    } finally {
      onBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">
        Sound
        <select className={inputClass + ' max-w-[15rem]'} value={value.sound} onChange={event => {
          const sound = event.target.value
          onChange(state.sounds.find(item => item.sound === sound) || { sound, soundName: '' })
        }}>
          {Object.entries(tones).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          {state.sounds.map(item => <option key={item.sound} value={item.sound}>{item.soundName}</option>)}
          {value.soundName && !state.sounds.some(item => item.sound === value.sound) && <option value={value.sound}>{value.soundName}</option>}
        </select>
      </label>
      <button type="button" className={buttonClass} onClick={() => play(value.sound)}>Preview</button>
      {android && <button type="button" className={buttonClass} onClick={chooseDeviceSound}>Choose phone alarm sound</button>}
      <label className={buttonClass + ' cursor-pointer'}>
        Upload audio
        <input className="sr-only" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" onChange={upload} />
      </label>
      {uploadError && <p role="alert" className="w-full text-sm text-rose-700">{uploadError}</p>}
      {audioBlocked && <p className="w-full text-sm text-slate-600">Sound could not play. Check your audio settings and try Preview again.</p>}
    </div>
  )
}

function Timer() {
  const { state, now, update, unlockAudio } = useClockAlarms()
  const [duration, setDuration] = useState([0, 5, 0])
  const [sound, setSound] = useState({ sound: defaultAlarmSound })
  const [busy, setBusy] = useState(false)
  const timer = state.timer
  const [hours, minutes, seconds] = duration
  const total = (hours * 3600 + minutes * 60 + seconds) * 1000
  const remaining = timer ? timer.endAt ? timer.endAt - now : timer.remaining : total

  function start(event) {
    event.preventDefault()
    const milliseconds = timer?.remaining ?? total
    if (milliseconds <= 0) return
    unlockAudio()
    update(previous => ({ ...previous, timer: { ...sound, ...timer, remaining: milliseconds, endAt: Date.now() + milliseconds } }))
  }

  const saveTimer = next => update(previous => ({ ...previous, timer: next }))

  return (
    <form onSubmit={start} className="space-y-4">
      <p aria-label="Time remaining" className="text-4xl font-bold tabular-nums">{formatDuration(remaining)}</p>
      {!timer && <>
        <div className="grid grid-cols-3 gap-2">
          {['Hours', 'Minutes', 'Seconds'].map((label, index) => (
            <label key={label} className="grid gap-1 text-sm">
              {label}
              <input className={inputClass + ' w-full'} type="number" min="0" max={index === 0 ? '99' : '59'} required
                value={duration[index]} onChange={event => setDuration(values => values.map((value, i) => i === index ? Number(event.target.value) : value))} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {[1, 5, 15, 25].map(value => <button type="button" key={value} className={buttonClass} onClick={() => setDuration([0, value, 0])}>{value} min</button>)}
        </div>
        <SoundPicker value={sound} onChange={setSound} onBusy={setBusy} />
      </>}
      <div className="flex gap-2">
        {timer?.endAt
          ? <button key="pause" type="button" className={primaryClass} onClick={() => {
            const left = timer.endAt - Date.now()
            if (left > 0) saveTimer({ ...timer, remaining: left, endAt: null })
          }}>Pause</button>
          : <button key="start" type="submit" className={primaryClass} disabled={busy || remaining <= 0}>{timer ? 'Resume' : 'Start timer'}</button>}
        {timer && <button type="button" className={buttonClass} onClick={() => saveTimer(null)}>Reset</button>}
      </div>
    </form>
  )
}

function AlarmList() {
  const { state, update, unlockAudio } = useClockAlarms()
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const change = fields => setDraft(previous => ({ ...previous, ...fields }))
  const changeAlarms = alarms => update(previous => ({ ...previous, alarms }))

  function save(event) {
    event.preventDefault()
    const item = {
      ...draft, id: draft.id || makeId(), label: draft.label.trim() || 'Alarm',
      enabled: draft.enabled ?? true, at: nextAlarm(draft.time, draft.days)
    }
    const alarms = draft.id ? state.alarms.map(alarm => alarm.id === draft.id ? item : alarm) : [...state.alarms, item]
    unlockAudio()
    if (changeAlarms(alarms)) setDraft(null)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">{state.alarms.length} alarms · {state.alarms.filter(item => item.enabled).length} on</p>
        {!draft && <button type="button" className={primaryClass} onClick={() => setDraft(emptyAlarm)}>Add alarm</button>}
      </div>
      {draft && (
        <form onSubmit={save} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap gap-2">
            <label className="grid gap-1 text-sm">
              Time
              <input type="time" className={inputClass} required value={draft.time} onChange={event => change({ time: event.target.value })} />
            </label>
            <label className="grid min-w-0 flex-1 gap-1 text-sm">
              Label
              <input className={inputClass} maxLength={60} value={draft.label} onChange={event => change({ label: event.target.value })} placeholder="Morning alarm" />
            </label>
          </div>
          <fieldset>
            <legend className="mb-1 text-sm">Repeat days</legend>
            <div className="flex flex-wrap gap-1">
              {weekdays.map((day, index) => (
                <button type="button" key={day} aria-pressed={draft.days.includes(index)}
                  className={draft.days.includes(index) ? primaryClass : buttonClass}
                  onClick={() => change({ days: draft.days.includes(index) ? draft.days.filter(value => value !== index) : [...draft.days, index] })}>{day}</button>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-600">{draft.days.length ? 'Repeats on the selected days.' : 'Rings once at the next occurrence.'}</p>
          </fieldset>
          <SoundPicker value={draft} onChange={change} onBusy={setBusy} />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={primaryClass}>Save alarm</button>
            <button type="button" disabled={busy} className={buttonClass} onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      )}
      {!draft && !state.alarms.length && <p className="text-sm text-slate-600">No alarms yet.</p>}
      <div className="grid gap-2" aria-label="Saved alarms">
      {state.alarms.map(item => (
        <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
          <div>
            <p className="font-semibold">{item.time} · {item.label}</p>
            <p className="text-xs text-slate-600">{item.enabled ? `Next ${displayTime(item.at)}` : 'Off'} · {item.days.length ? weekdays.filter((_, index) => item.days.includes(index)).join(', ') : 'Once'}</p>
          </div>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={item.enabled ? primaryClass : buttonClass} disabled={!!draft} aria-pressed={item.enabled} aria-label={`Enable ${item.label}`}
              onClick={() => changeAlarms(state.alarms.map(alarm => alarm.id === item.id ? { ...alarm, enabled: !alarm.enabled, at: nextAlarm(alarm.time, alarm.days) } : alarm))}>{item.enabled ? 'On' : 'Off'}</button>
            <button type="button" disabled={!!draft} className={buttonClass} onClick={() => setDraft(item)}>Edit</button>
            <button type="button" disabled={!!draft} className={buttonClass} onClick={() => {
              if (window.confirm(`Delete “${item.label}”?`)) changeAlarms(state.alarms.filter(alarm => alarm.id !== item.id))
            }}>Delete</button>
          </div>
        </div>
      ))}
      </div>
    </div>
  )
}

export default function TimeAlarmsPanel({ view }) {
  const { error, permission, requestPermission } = useClockAlarms()
  return (
    <div className="space-y-4 text-slate-900">
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {android && permission && (!permission.exact || !permission.notifications) && (
        <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          <p>Allow alarms and notifications so they can ring on time with Dismiss and Snooze controls.</p>
          <div className="flex flex-wrap gap-2">
            {!permission.exact && <button type="button" className={buttonClass} onClick={() => requestPermission('exact')}>Allow exact alarms</button>}
            {!permission.notifications && <button type="button" className={buttonClass} onClick={() => requestPermission('notifications')}>Allow notifications</button>}
          </div>
        </div>
      )}
      {android && <p className="text-xs text-slate-600">Alarms can ring with the screen locked while your phone is on. Check your alarm volume in Android sound settings.</p>}
      {!android && <p className="text-xs text-slate-600">Keep Daily Tracker open and your device awake. Use Preview to check that sound plays.</p>}
      <div hidden={view !== 'Timer'}><Timer /></div>
      <div hidden={view !== 'Alarms'}><AlarmList /></div>
    </div>
  )
}
