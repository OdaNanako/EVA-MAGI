'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('magiBridge', {
  isDesktop: true,
  listArchive: () => ipcRenderer.invoke('magi:archive:list'),
  saveRecord: (record) => ipcRenderer.invoke('magi:archive:save', record),
  deleteRecord: (id) => ipcRenderer.invoke('magi:archive:delete', id),
  getSettings: () => ipcRenderer.invoke('magi:settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('magi:settings:save', settings),
  getAIPresets: () => ipcRenderer.invoke('magi:ai:presets'),
  testSeat: (seatId) => ipcRenderer.invoke('magi:ai:test', seatId),
  testApi: () => ipcRenderer.invoke('magi:ai:test', 'MELCHIOR-1'),
  listModels: () => ipcRenderer.invoke('magi:ai:models'),
  deliberateAI: (input) => ipcRenderer.invoke('magi:ai:deliberate', input),
  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url)
});
