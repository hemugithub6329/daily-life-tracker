import DailyChecklist from './DailyChecklist.jsx'

export default function DailyHomeTasks({ selectedDate }) {
  return <DailyChecklist kind="homeTasks" selectedDate={selectedDate} />
}
