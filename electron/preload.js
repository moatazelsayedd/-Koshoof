// preload.js
// Runs in renderer process with access to Node.js APIs
// Exposes safe APIs to the frontend via contextBridge

const { contextBridge, ipcRenderer } = require('electron');

let _checkinBaseUrl = '';
try {
  // Use sendSync to get the base URL synchronously without needing fs/path
  _checkinBaseUrl = ipcRenderer.sendSync('get-checkin-base-url-sync') || '';
} catch (e) {
  _checkinBaseUrl = '';
}

contextBridge.exposeInMainWorld('electronAPI', {
  // Expose the backend port so frontend can build API URLs
  getBackendPort: () => ipcRenderer.invoke('get-backend-port'),

  // App version
  getVersion: () => ipcRenderer.invoke('get-version'),

  // CheckIn Base URL — synchronously available as a plain string
  checkinBaseUrl: _checkinBaseUrl,

  // Also available async for compatibility
  getCheckinBaseUrl: () => ipcRenderer.invoke('get-checkin-base-url'),
});
