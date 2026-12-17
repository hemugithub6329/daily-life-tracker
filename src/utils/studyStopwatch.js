export const splitSessionByDate = (session) => {
  const startTime = new Date(session.startTime).getTime()
  const endTime = new Date(session.endTime).getTime()
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) return []

  const totalDuration = Math.max(0, Math.floor(session.duration || (endTime - startTime) / 1000))
  const totalWallSeconds = Math.max(1, Math.floor((endTime - startTime) / 1000))
  const segments = []
  let cursor = startTime
  let assignedDuration = 0

  while (cursor < endTime) {
    const cursorDate = new Date(cursor)
    const nextMidnight = new Date(
      cursorDate.getFullYear(),
      cursorDate.getMonth(),
      cursorDate.getDate() + 1
    ).getTime()
    const segmentEnd = Math.min(endTime, nextMidnight)
    const segmentWallSeconds = Math.floor((segmentEnd - cursor) / 1000)
    const isLastSegment = segmentEnd === endTime
    const duration = isLastSegment
      ? totalDuration - assignedDuration
      : Math.floor(totalDuration * segmentWallSeconds / totalWallSeconds)
    const date = [
      cursorDate.getFullYear(),
      String(cursorDate.getMonth() + 1).padStart(2, '0'),
      String(cursorDate.getDate()).padStart(2, '0')
    ].join('-')

    segments.push({
      date,
      session: {
        ...session,
        id: `${session.id}:${date}`,
        startTime: new Date(cursor).toISOString(),
        endTime: new Date(segmentEnd).toISOString(),
        duration
      }
    })
    assignedDuration += duration
    cursor = segmentEnd
  }

  return segments
}

export const desktopStopwatchKey = 'daily-tracker-study-stopwatch'

export function savedDesktopStopwatch() {
  try { return JSON.parse(localStorage.getItem(desktopStopwatchKey)) || {} } catch { return {} }
}

export function storeDesktopStopwatch(value) {
  if (value) localStorage.setItem(desktopStopwatchKey, JSON.stringify(value))
  else localStorage.removeItem(desktopStopwatchKey)
}
