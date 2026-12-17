import Dashboard from './pages/Dashboard.jsx'
import { ClockAlarmsProvider } from './features/alarms/ClockAlarmsProvider.jsx'

function App() {
  return (
    <ClockAlarmsProvider>
      <Dashboard />
    </ClockAlarmsProvider>
  )
}

export default App
