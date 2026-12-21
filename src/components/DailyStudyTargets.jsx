import DailyChecklist from './DailyChecklist.jsx'

export default function DailyStudyTargets({ selectedDate }) {
  return <DailyChecklist kind="studyTargets" selectedDate={selectedDate} />
}
