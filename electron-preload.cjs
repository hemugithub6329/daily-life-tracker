const { contextBridge, ipcRenderer } = require('electron')

// Expose controlled API to renderer via contextBridge (security best practice)
contextBridge.exposeInMainWorld('electronAPI', {
  // File operations
  readFile: () => ipcRenderer.invoke('read-file'),
  writeFile: (data) => ipcRenderer.invoke('write-file', data),
  getDataPath: () => ipcRenderer.invoke('get-data-path'),
  episodeStorage: (operation, args) => ipcRenderer.invoke('episode-storage', operation, args),
  
  // Import/Export
  exportData: (data) => ipcRenderer.invoke('export-data', data),
  
  // Platform info
  isElectron: true,
  platform: process.platform
})
