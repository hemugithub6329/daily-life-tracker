import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import ModalDialog from '../../components/ModalDialog.jsx'
import { useAppBackHandler } from '../../utils/backNavigation.js'
import { nextAlarm, withStarterAlarms } from './schedule.js'

const StorageKey = 'dailyTracker.timeAlarms.v1'
const AudioDatabase = 'DailyTrackerAlarmAudio'
const TimeAlarms = registerPlugin('TimeAlarms')
export const android = Capacitor.getPlatform() === 'android'
export const defaultAlarmSound = android ? 'system:default' : 'pulse'
export const tones = {
  ...(android ? { 'system:default': 'Android default alarm' } : {}),
  sunrise: 'Rising buzzer', chime: 'Digital bell', pulse: 'Wake-up pulse'
}
const defaultState = { alarms: [], timer: null, snoozes: [], sounds: [] }
const ClockContext = createContext(null)
export const useClockAlarms = () => useContext(ClockContext)
export const makeId = () => crypto.randomUUID()
const timerJob = timer => ({ ...timer, id: 'timer', label: 'Timer complete', at: timer.endAt, days: [] })

function load() {
  let saved
  try {
    saved = JSON.parse(localStorage.getItem(StorageKey))
  } catch {}
  return withStarterAlarms({ ...defaultState, ...saved }, defaultAlarmSound)
}

export const pickAndroidAlarmSound = sound => TimeAlarms.pickSound({ sound })

function audioFile(id, file) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(AudioDatabase, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('files', file ? 'readwrite' : 'readonly')
      const store = transaction.objectStore('files')
      const operation = file ? store.put(file, id) : store.get(id)
      transaction.oncomplete = () => { db.close(); resolve(operation.result) }
      transaction.onabort = () => { db.close(); reject(transaction.error) }
    }
  })
}

const encodeSound = file => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})

async function storeSound(id, file) {
  if (android) {
    await TimeAlarms.saveSound({ id, base64: await encodeSound(file) })
  } else {
    await audioFile(id, file)
  }
}

export async function saveSound(file) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose an audio file up to 10 MB.')
  const id = makeId()
  await storeSound(id, file)
  return { sound: id, soundName: file.name }
}

export async function backupAlarms(alarms) {
  const sounds = []
  for (const id of new Set(alarms.map(alarm => alarm.sound))) {
    if (!/^[a-f0-9-]{36}$/.test(id)) continue
    if (android) {
      const { base64 } = await TimeAlarms.readSound({ id })
      if (base64) sounds.push({ id, base64, type: '' })
    } else {
      const file = await audioFile(id)
      if (file) sounds.push({ id, base64: await encodeSound(file), type: file.type })
    }
  }
  return { alarms, sounds }
}

export async function prepareRestoredAlarms({ alarms, sounds }, now = new Date()) {
  const replacements = new Map()
  for (const sound of sounds) {
    const id = makeId()
    const bytes = Uint8Array.from(atob(sound.base64), character => character.charCodeAt(0))
    await storeSound(id, new Blob([bytes], { type: sound.type }))
    replacements.set(sound.id, id)
  }
  return alarms.map(alarm => {
    const sound = replacements.get(alarm.sound) || (Object.hasOwn(tones, alarm.sound) ? alarm.sound : defaultAlarmSound)
    const { soundName, ...fields } = alarm
    const enabled = alarm.enabled && (alarm.days.length > 0 || alarm.at > now.getTime())
    return {
      ...fields, enabled, sound,
      ...(replacements.has(alarm.sound) ? { soundName } : {}),
      at: enabled && alarm.days.length ? nextAlarm(alarm.time, alarm.days, now) : alarm.at
    }
  })
}

export function defaultAlarms() {
  return withStarterAlarms(defaultState, defaultAlarmSound).alarms
}

const builtInUrl = sound => new URL(
  `${import.meta.env.BASE_URL}alarms/${Object.hasOwn(tones, sound) ? sound : 'pulse'}.wav`,
  document.baseURI
).href

export function ClockAlarmsProvider({ children }) {
  const [state, setState] = useState(load)
  const [now, setNow] = useState(Date.now)
  const [queue, setQueue] = useState([])
  const [error, setError] = useState('')
  const [permission, setPermission] = useState(null)
  const [audioBlocked, setAudioBlocked] = useState(false)
  const audio = useRef(null)
  const audioElement = useRef(null)
  const ringing = queue[0]
  const lastState = useRef(state)
  const playback = useRef(0)
  const syncRevision = useRef(0)

  function update(change) {
    const next = change(lastState.current)
    try {
      localStorage.setItem(StorageKey, JSON.stringify(next))
      lastState.current = next
      setState(next)
      return true
    } catch {
      setError('The device could not save your alarms.')
      return false
    }
  }

  async function syncAndroid() {
    if (!android) return
    const revision = ++syncRevision.current
    try {
      const current = lastState.current
      const jobs = current.alarms.filter(item => item.enabled)
      if (current.timer?.endAt) jobs.push(timerJob(current.timer))
      const status = await TimeAlarms.sync({ jobs })
      if (revision === syncRevision.current) {
        setPermission(status)
        setError('')
      }
      return status
    } catch (failure) {
      if (revision === syncRevision.current) setError(failure.message || 'Android could not schedule your alarms.')
    }
  }

  useEffect(() => {
    syncAndroid()
  }, [state])

  useEffect(() => {
    function tick() { setNow(Date.now()) }
    function foreground() { tick(); if (!document.hidden) syncAndroid() }
    const interval = setInterval(tick, 1000)
    window.addEventListener('focus', foreground)
    document.addEventListener('visibilitychange', foreground)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', foreground)
      document.removeEventListener('visibilitychange', foreground)
    }
  }, [])

  useEffect(() => {
    const current = lastState.current
    // Give the Android receiver time to consume the pending occurrence.
    const cutoff = now - (android ? 15_000 : 0)
    const due = current.alarms.filter(item => item.enabled && item.at <= cutoff)
    const snoozes = current.snoozes.filter(item => item.at <= now)
    const timer = current.timer?.endAt && current.timer.endAt <= cutoff ? timerJob(current.timer) : null
    if (!due.length && !snoozes.length && !timer) return
    if (!update(previous => ({
      ...previous,
      alarms: previous.alarms.map(item => {
        if (!due.includes(item)) return item
        return item.days.length
          ? { ...item, at: nextAlarm(item.time, item.days, new Date(now)) }
          : { ...item, enabled: false }
      }),
      snoozes: previous.snoozes.filter(item => !snoozes.includes(item)),
      timer: timer ? null : previous.timer
    }))) return
    if (!android) {
      const recentlyDue = [...due, ...snoozes, ...(timer ? [timer] : [])]
        .filter(item => now - item.at < 10 * 60_000)
        .sort((a, b) => a.at - b.at)
      if (recentlyDue.length) setQueue(items => [...items, ...recentlyDue])
    }
  }, [now])

  function stopAudio() {
    playback.current++
    if (!audio.current) return
    audio.current.element.pause()
    clearTimeout(audio.current.timeout)
    if (audio.current.blobUrl) URL.revokeObjectURL(audio.current.blobUrl)
    audio.current = null
  }

  async function play(sound, loop = false, quiet = false) {
    stopAudio()
    const turn = playback.current
    setAudioBlocked(false)
    try {
      if (android) {
        await TimeAlarms.preview({ sound })
        return
      }
      const file = Object.hasOwn(tones, sound) ? null : await audioFile(sound)
      if (turn !== playback.current) return
      const blobUrl = file ? URL.createObjectURL(file) : null
      const element = audioElement.current ??= new Audio()
      element.src = blobUrl || builtInUrl(sound)
      element.loop = loop
      element.muted = quiet
      audio.current = { element, blobUrl }
      try {
        await element.play()
      } catch (failure) {
        if (!blobUrl || failure.name === 'NotAllowedError' || turn !== playback.current) throw failure
        element.src = builtInUrl('sunrise')
        await element.play()
      }
      if (!loop && turn === playback.current) audio.current.timeout = setTimeout(stopAudio, quiet ? 100 : 5_000)
    } catch {
      if (turn === playback.current) setAudioBlocked(true)
    }
  }

  useEffect(() => {
    if (!ringing) return
    play(ringing.sound, true)
    return stopAudio
  }, [ringing])

  async function requestPermission(kind) {
    if (!android) return
    try {
      await TimeAlarms.requestSetup({ kind })
      await syncAndroid()
    } catch (failure) {
      setError(failure.message || 'Could not open Android alarm settings.')
    }
  }

  function snooze() {
    if (!update(previous => ({
      ...previous,
      snoozes: [...previous.snoozes, { ...ringing, id: makeId(), at: Date.now() + 5 * 60_000 }]
    }))) return
    setQueue(items => items.slice(1))
  }

  function dismiss() { setQueue(items => items.slice(1)) }
  useAppBackHandler(() => { dismiss(); return true }, Boolean(ringing), 100)

  return (
    <ClockContext.Provider value={{
      state, now, update, error, permission, requestPermission, play, audioBlocked, syncAndroid,
      unlockAudio: () => { if (!android && !ringing) play('chime', false, true) }
    }}>
      {children}
      {ringing && (
        <ModalDialog open onClose={dismiss} labelledBy="ringing-title" className="open:grid open:place-items-center">
          <section className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 id="ringing-title" className="text-2xl font-bold">{ringing.label}</h2>
            {audioBlocked && <button type="button" className="mt-3 underline" onClick={() => play(ringing.sound, true)}>Play alarm sound</button>}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" autoFocus className="rounded-lg bg-indigo-700 px-4 py-3 text-white" onClick={dismiss}>Dismiss</button>
              <button type="button" className="rounded-lg bg-slate-100 px-4 py-3" onClick={snooze}>Snooze 5 min</button>
            </div>
          </section>
        </ModalDialog>
      )}
    </ClockContext.Provider>
  )
}
