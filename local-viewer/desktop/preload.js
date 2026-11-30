// Minimal bridge for the viewer only (the bank page gets no preload).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('redstoneApp', {
  getState: () => ipcRenderer.invoke('rs:state'),
  onUpdate: cb => ipcRenderer.on('rs:update', (_e, s) => cb(s)),
  refresh: () => ipcRenderer.invoke('rs:refresh'),
  getPrefs: () => ipcRenderer.invoke('rs:getPrefs'),
  setPrefs: p => ipcRenderer.invoke('rs:setPrefs', p),
  getModel: () => ipcRenderer.invoke('rs:getModel'),
  setModel: m => ipcRenderer.invoke('rs:setModel', m),
});
