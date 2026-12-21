export const checklistCheckFields = {
  studyTargets: 'completedFixedStudyTargets',
  homeTasks: 'completedFixedHomeTasks'
}

export function dailyChecklistForDate(data, date, kind) {
  const day = data[date]
  const plans = data.fixedChecklistPlans?.[kind] ?? []
  const plan = plans.reduce((latest, revision) =>
    revision.date <= date && (!latest || revision.date > latest.date) ? revision : latest, null)
  const completed = new Set(day?.[checklistCheckFields[kind]] ?? [])
  return {
    fixed: (plan?.items ?? []).map(item => ({ ...item, completed: completed.has(item.id) })),
    custom: day?.[kind] ?? []
  }
}

// Keep earlier daily lists so editing a repeating item cannot change historical totals.
export function reviseChecklistPlan(plans, kind, date, items) {
  const earlierPlans = (plans?.[kind] ?? []).filter(plan => plan.date !== date)
  const revision = { date, items: items.map(({ id, text }) => ({ id, text })) }
  return { ...plans, [kind]: [...earlierPlans, revision].sort((a, b) => a.date.localeCompare(b.date)) }
}

export function checklistStats({ fixed, custom }) {
  const items = [...fixed, ...custom]
  const completed = items.filter(item => item.completed).length
  const total = items.length
  return { completed, total, percentage: total ? Math.round(completed / total * 100) : 0 }
}
