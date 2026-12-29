const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('player', {
  init: () => ipcRenderer.invoke('pl-init'),
  onState: (cb) => ipcRenderer.on('pl-state', (_e, d) => cb(d)),
  set: (patch) => ipcRenderer.send('hs-set', patch),
  act: (name, arg) => ipcRenderer.send('pl-act', name, arg),
});
