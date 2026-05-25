// activation-preload.js — Preload for the Activation Window
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('activationAPI', {
  // Submit an activation code to the licensing server
  activate: (code) => ipcRenderer.invoke('activate-license', code),

  // Get the stable device ID for display
  getDeviceId: () => ipcRenderer.invoke('get-device-id'),

  // Get the app version for footer display
  getVersion: () => ipcRenderer.invoke('get-version'),

  // Open WhatsApp support in the default browser
  openWhatsApp: () => {
    ipcRenderer.invoke('open-whatsapp');
  },
});
