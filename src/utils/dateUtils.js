import { format, startOfWeek, addDays, parseISO, subDays, differenceInCalendarDays, isValid } from 'date-fns'

export const formatDate = (date) => {
  return format(date, 'yyyy-MM-dd')
}

export const formatDisplayDate = (date) => {
  return format(date, 'MMMM dd, yyyy')
}

export const getToday = () => {
  return formatDate(new Date())
}

export const getDaysInWeek = (date) => {
  const start = startOfWeek(date, { weekStartsOn: 1 })
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export const calculateCountdown = (targetDate, now = new Date()) => {
  if (!targetDate) return { days: 0, message: 'No target date set' }
  
  const target = parseISO(targetDate)
  if (!isValid(target)) return { days: 0, message: 'Invalid target date' }
  const diffDays = differenceInCalendarDays(target, now)
  
  if (diffDays < 0) {
    return { days: Math.abs(diffDays), overdue: true, message: diffDays === -1 ? 'day overdue' : 'days overdue' }
  } else if (diffDays === 0) {
    return { days: 0, message: 'Today is the day!' }
  } else {
    return { days: diffDays, message: diffDays === 1 ? 'day remaining' : 'days remaining' }
  }
}

export const getHabitCompletionColor = (completed, total) => {
  if (total === 0) return 'bg-gray-200'
  const percentage = (completed / total) * 100
  
  if (percentage === 100) return 'bg-green-500'
  if (percentage >= 85) return 'bg-green-400'
  if (percentage >= 50) return 'bg-green-300'
  if (percentage >= 25) return 'bg-green-200'
  return 'bg-red-200'
}

export function fixedHabitsForDay(saved, template, useTemplate) {
  if (!useTemplate && saved) return saved
  return Object.fromEntries(template.map(name => [name, saved?.[name] === true]))
}

export function habitStats(habits = {}, customHabits = []) {
  const fixedCompleted = Object.values(habits).filter(Boolean).length
  const customCompleted = customHabits.filter(h => h.status === 'completed').length
  const completed = fixedCompleted + customCompleted
  const total = Object.keys(habits).length + customHabits.length
  return { completed, total, percentage: total ? Math.round(completed / total * 100) : 0 }
}

export const calculateProgress = (habits, customHabits) => habitStats(habits, customHabits).percentage

export function dailyProgress(day, todayHabits) {
  const { completed, total } = habitStats(todayHabits ?? day?.habits, day?.customHabits)
  const targets = day?.studyTargets ?? []
  const combinedTotal = total + targets.length
  return combinedTotal ? Math.round((completed + targets.filter(target => target.completed).length) / combinedTotal * 100) : 0
}

// An incomplete current day can still be finished. Earlier days must be consecutive.
export const calculateStreak = (allData, fixedHabitsList, today = new Date()) => {
  let streak = 0
  for (let offset = 0; offset <= Object.keys(allData || {}).length; offset++) {
    const day = allData?.[formatDate(subDays(today, offset))]
    const habits = offset === 0 ? fixedHabitsForDay(day?.habits, fixedHabitsList || [], Boolean(fixedHabitsList)) : day?.habits
    const { completed, total } = habitStats(habits, day?.customHabits)
    if (total > 0 && completed === total) streak++
    else if (offset > 0) break
  }
  return streak
}

// Get random quote ensuring no immediate repeats
export const getRandomQuote = (quotes, usedQuotes = []) => {
  if (quotes.length === 0) return ''
  if (quotes.length === 1) return quotes[0]
  
  // Filter out recently used quotes
  const available = quotes.filter(q => !usedQuotes.includes(q))
  
  // If all quotes were used, reset
  const pool = available.length > 0 ? available : quotes
  
  return pool[Math.floor(Math.random() * pool.length)]
}
