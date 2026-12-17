import React from 'react'
import ReactDOM from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import App from './App.jsx'
import './index.css'

// Remove the retired feature's files from existing profiles, including partial downloads.
try {
  const cleanup = indexedDB.deleteDatabase('dailyTrackerAssistantModels')
  cleanup.onerror = () => console.warn('Could not remove the retired model cache:', cleanup.error)
  localStorage.removeItem('dailyTrackerLocalAssistantProfile')
} catch (error) {
  console.warn('Could not remove retired feature data:', error)
}

// Initialize Capacitor if running on mobile
async function initializeApp() {
  try {
    if (Capacitor.isNativePlatform()) {
      const { SplashScreen } = await import('@capacitor/splash-screen')
      // Hide splash screen when app is ready
      setTimeout(() => {
        SplashScreen.hide().catch(err => console.error('Failed to hide splash screen:', err))
      }, 500)
    }
  } catch (err) {
    console.log('Running on web')
  }
}

initializeApp()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
