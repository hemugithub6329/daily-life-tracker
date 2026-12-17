export function nextAlarm(time, days, now = new Date()) {
  const [hour, minute] = time.split(':').map(Number)
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute)
    if (candidate > now && (!days.length || days.includes((now.getDay() + offset) % 7))) {
      return candidate.getTime()
    }
  }
  return null
}

export function formatDuration(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':')
}
export function withStarterAlarms(state, sound) {
  if (state.starterAlarmsAdded) return state
  const alarms = [...state.alarms]
  const times = ['06:00', '06:30', '07:00', '07:30', '08:00', '09:00', '12:00', '15:00', '18:00', '22:00']
  for (let index = alarms.length; index < times.length; index++) {
    alarms.push({
      id: `starter-${index + 1}`, label: `Alarm ${index + 1}`, time: times[index],
      enabled: false, days: [], sound, at: null
    })
  }
  return { ...state, alarms, starterAlarmsAdded: true }
}
