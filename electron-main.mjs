import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import { fileURLToPath } from 'url'
import { dirname, isAbsolute, join } from 'path'
import fs from 'fs'
import { createEpisodeStorage } from './electron-episode-storage.mjs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Packaged code lives in a read-only ASAR. Keep user data outside the installation.
const DEFAULT_DATA_DIR = app.isPackaged ? join(app.getPath('userData'), 'data') : join(__dirname, 'data')
const locationFile = join(app.getPath('userData'), app.isPackaged ? 'data-location.json' : 'dev-data-location.json')
let DATA_DIR = DEFAULT_DATA_DIR
let DATA_FILE
let PATHS

function setDataDirectory(root) {
  DATA_DIR = root
  DATA_FILE = join(root, 'data.json')
  PATHS = {
    countdown: join(root, 'countdown.json'),
    habits: join(root, 'habits.json'),
    customHabits: join(root, 'custom-habits.json'),
    fixedHabitsList: join(root, 'fixed-habits-list.json'),
    quotes: join(root, 'quotes.json'),
    goals: join(root, 'goals.json'),
    misfits: join(root, 'misfits', 'episodes.json'),
    customMisfitsSubjects: join(root, 'misfits', 'custom-subjects.json'),
    psir: join(root, 'psir', 'episodes.json'),
    customPsirSeasons: join(root, 'psir', 'custom-seasons.json'),
    studyTargets: join(root, 'study-targets.json'),
    homeTasks: join(root, 'home-tasks.json'),
    dailyNotes: join(root, 'daily-notes.json'),
    settings: join(root, 'settings.json')
  }
}

try {
  const configured = JSON.parse(fs.readFileSync(locationFile, 'utf8')).root
  if (typeof configured === 'string' && isAbsolute(configured)) DATA_DIR = configured
} catch (error) {
  if (error.code !== 'ENOENT') console.warn('Could not read the data location:', error.message)
}
setDataDirectory(DATA_DIR)

let mainWindow = null
const episodeStorage = createEpisodeStorage({
  app, dialog, window: () => mainWindow, getRoot: () => DATA_DIR, setRoot: setDataDirectory,
  defaultRoot: DEFAULT_DATA_DIR, pointer: locationFile
})
let dataQueue = Promise.resolve()

function withDataDirectory(action) {
  const result = dataQueue.then(action)
  dataQueue = result.catch(() => {})
  return result
}

function checkDataDirectory() {
  if (DATA_DIR !== DEFAULT_DATA_DIR && !fs.existsSync(join(DATA_DIR, '.daily-tracker'))) {
    throw new Error('The selected Daily Tracker data folder is unavailable.')
  }
}

function ensureDataDir() {
  checkDataDirectory()
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
  
  // Create subdirectories
  const subdirs = ['misfits', 'psir', 'backups']
  subdirs.forEach(dir => {
    const dirPath = join(DATA_DIR, dir)
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true })
    }
  })
}

function mergeDateEntries(target, source) {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/
  Object.entries(source).forEach(([key, value]) => {
    if (dateRegex.test(key) && value && typeof value === 'object' && !Array.isArray(value)) {
      target[key] = { ...(target[key] || {}), ...value }
    } else if (target[key] === undefined) {
      target[key] = value
    }
  })
}

// Read individual structured files
function readStructuredData() {
  ensureDataDir()
  const data = {}
  
  try {
    // Countdown
    if (fs.existsSync(PATHS.countdown)) {
      data.countdown = JSON.parse(fs.readFileSync(PATHS.countdown, 'utf8'))
    }
    
    // Habits (date-based)
    if (fs.existsSync(PATHS.habits)) {
      const habitsData = JSON.parse(fs.readFileSync(PATHS.habits, 'utf8'))
      mergeDateEntries(data, habitsData)
    }
    
    // Custom habits template
    if (fs.existsSync(PATHS.customHabits)) {
      data.customHabits = JSON.parse(fs.readFileSync(PATHS.customHabits, 'utf8'))
    }
    
    // Fixed habits list
    if (fs.existsSync(PATHS.fixedHabitsList)) {
      data.fixedHabitsList = JSON.parse(fs.readFileSync(PATHS.fixedHabitsList, 'utf8'))
    }
    
    // Quotes
    if (fs.existsSync(PATHS.quotes)) {
      data.quotes = JSON.parse(fs.readFileSync(PATHS.quotes, 'utf8'))
    }
    
    // Goals
    if (fs.existsSync(PATHS.goals)) {
      data.goals = JSON.parse(fs.readFileSync(PATHS.goals, 'utf8'))
    }
    
    // Misfits episodes
    if (fs.existsSync(PATHS.misfits)) {
      data.misfitsEpisodes = JSON.parse(fs.readFileSync(PATHS.misfits, 'utf8'))
    }
    
    // Custom Misfits subjects
    if (fs.existsSync(PATHS.customMisfitsSubjects)) {
      data.customMisfitsSubjects = JSON.parse(fs.readFileSync(PATHS.customMisfitsSubjects, 'utf8'))
    }
    
    // PSIR episodes
    if (fs.existsSync(PATHS.psir)) {
      data.psirEpisodes = JSON.parse(fs.readFileSync(PATHS.psir, 'utf8'))
    }
    
    // Custom PSIR seasons
    if (fs.existsSync(PATHS.customPsirSeasons)) {
      data.customPSIRSeasons = JSON.parse(fs.readFileSync(PATHS.customPsirSeasons, 'utf8'))
    }
    
    // Study targets
    if (fs.existsSync(PATHS.studyTargets)) {
      const targetsData = JSON.parse(fs.readFileSync(PATHS.studyTargets, 'utf8'))
      mergeDateEntries(data, targetsData)
    }

    // Home tasks (date-based)
    if (fs.existsSync(PATHS.homeTasks)) {
      const homeTasksData = JSON.parse(fs.readFileSync(PATHS.homeTasks, 'utf8'))
      mergeDateEntries(data, homeTasksData)
    }
    
    // Daily notes
    if (fs.existsSync(PATHS.dailyNotes)) {
      const notesData = JSON.parse(fs.readFileSync(PATHS.dailyNotes, 'utf8'))
      mergeDateEntries(data, notesData)
    }
    
  } catch (error) {
    console.error('Error reading structured data:', error)
  }
  
  return data
}

// Legacy read function for backward compatibility
function readDataFile() {
  checkDataDirectory()
  if (fs.existsSync(DATA_FILE)) return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
  const legacy = readStructuredData()
  return Object.keys(legacy).length ? legacy : null
}

function writeDataFile(data) {
  ensureDataDir()
  const temporary = DATA_FILE + '.pending'
  try {
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2), { flush: true })
    fs.renameSync(temporary, DATA_FILE)
  } catch (error) {
    console.error('Could not save Daily Tracker data:', error)
    return false
  } finally {
    try { fs.rmSync(temporary, { force: true }) }
    catch (error) { console.warn('Could not remove temporary tracker data:', error.code) }
  }
  if (data.notesVault && fs.existsSync(PATHS.dailyNotes)) {
    try { fs.unlinkSync(PATHS.dailyNotes) }
    catch (error) { console.warn('Could not retire the old note mirror:', error.code) }
  }
  return true
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 640,
    minHeight: 600,
    webPreferences: {
      backgroundThrottling: false,
      preload: join(__dirname, 'electron-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    },
    titleBarStyle: 'default',
    show: false,
  })

  // Check if running from packaged app or development
  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged
  
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    // In production, load from the packed app resources
    // Try multiple possible paths since electron-builder may place files differently
    const possiblePaths = [
      join(__dirname, 'dist', 'index.html'),
      join(__dirname, 'dist', 'index.html'),
      join(process.resourcesPath, 'app', 'dist', 'index.html'),
      join(app.getAppPath(), 'dist', 'index.html')
    ]
    
    let indexPath = possiblePaths[0]
    
    // Find the first path that exists
    for (const path of possiblePaths) {
      if (fs.existsSync(path)) {
        indexPath = path
        break
      }
    }
    
    console.log('Loading from:', indexPath)
    console.log('__dirname:', __dirname)
    console.log('resourcesPath:', process.resourcesPath)
    console.log('appPath:', app.getAppPath())
    
    mainWindow.loadFile(indexPath).catch(err => {
      console.error('Failed to load index.html:', err)
      // Show error in window
      mainWindow.loadURL(`data:text/html,<h1>Error loading app</h1><pre>${err.message}</pre>`)
    })
  }

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', event => event.preventDefault())
  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(() => {
  void fs.promises.rm(join(app.getPath('userData'), 'assistant-credential.bin'), { force: true })
    .catch(error => console.warn('Could not remove retired credential:', error.code))
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

ipcMain.handle('read-file', () => {
  return withDataDirectory(readDataFile)
})

ipcMain.handle('write-file', (event, data) => {
  return withDataDirectory(() => writeDataFile(data))
})

ipcMain.handle('episode-storage', (_event, operation, args) =>
  withDataDirectory(() => episodeStorage(operation, args)))

ipcMain.handle('export-data', async (_event, data) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: 'daily-tracker-backup.json',
    filters: [{ name: 'JSON Files', extensions: ['json'] }]
  })
  
  if (!result.canceled && result.filePath) {
    fs.writeFileSync(result.filePath, JSON.stringify(data ?? readDataFile(), null, 2))
    return { success: true, path: result.filePath }
  }
  return { success: false }
})

ipcMain.handle('get-data-path', () => {
  return DATA_FILE
})
