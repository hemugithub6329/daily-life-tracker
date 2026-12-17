import { useRef, useState } from 'react'
import ModalDialog from '../../components/ModalDialog.jsx'
import { useAppBackHandler } from '../../utils/backNavigation.js'
import guide from './chapters.json'

const media = path => `${import.meta.env.BASE_URL}guide/${path}?v=4`
const stamp = seconds => {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

export const walkthroughDuration = () => stamp(guide.duration)

export default function WalkthroughDialog({ onClose }) {
  const player = useRef(null)
  const pendingSeek = useRef(null)
  const [time, setTime] = useState(0)
  const [failed, setFailed] = useState(false)
  function close() {
    player.current?.pause()
    onClose()
  }
  useAppBackHandler(() => { close(); return true }, true, 50)

  const active = guide.chapters.findLastIndex(chapter => chapter.start <= time)

  function seek(start) {
    const video = player.current
    setTime(start)
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) video.currentTime = start
    else pendingSeek.current = start
    void video.play().catch(() => {})
  }

  return (
    <ModalDialog open onClose={close} labelledBy="app-walkthrough-title">
      <section className="mx-auto max-w-5xl space-y-4 rounded-2xl bg-white p-3 text-slate-900 shadow-xl sm:p-5">
        <header className="flex items-center justify-between gap-3">
          <div>
            <h2 id="app-walkthrough-title" className="text-xl font-bold">App walkthrough</h2>
            <p className="text-sm text-slate-600">{walkthroughDuration()} · English narration</p>
          </div>
          <button type="button" onClick={close}
            className="min-h-11 shrink-0 rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50">
            Close walkthrough
          </button>
        </header>
        <video ref={player} controls autoPlay playsInline preload="metadata" aria-label="Daily Tracker video walkthrough"
          className="aspect-video w-full rounded-xl bg-slate-950"
          poster={media('walkthrough-poster.jpg')}
          onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
          onLoadedMetadata={event => {
            if (pendingSeek.current !== null) {
              event.currentTarget.currentTime = pendingSeek.current
              pendingSeek.current = null
            }
          }}
          onError={() => setFailed(true)}>
          <source src={media('walkthrough.mp4')} type="video/mp4" />
          <track kind="captions" label="English" srcLang="en" src={media('walkthrough.vtt')} />
        </video>
        {failed && <p role="alert" className="text-sm text-rose-700">This player could not open the walkthrough. <a className="underline" href={media('walkthrough.mp4')} download="daily-tracker-walkthrough.mp4">Save the video</a> to play it in another app.</p>}
        <nav aria-label="Walkthrough chapters">
          <h3 className="mb-2 text-sm font-bold">Jump to a feature</h3>
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {guide.chapters.map((chapter, index) => (
              <li key={chapter.start}>
                <button type="button" disabled={failed} onClick={() => seek(chapter.start)}
                  aria-current={index === active ? 'step' : undefined}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${index === active ? 'border-indigo-200 bg-indigo-50 font-semibold text-indigo-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                  <span className="shrink-0 tabular-nums text-indigo-700">{stamp(chapter.start)}</span>
                  <span>{chapter.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </section>
    </ModalDialog>
  )
}
