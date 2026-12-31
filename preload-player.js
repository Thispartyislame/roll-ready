const { contextBridge, ipcRenderer } = require('electron');

// The player window has no access to the database or the GM's data API. It can only read the
// sanitized public tracker state, toggle full screen, dock to the screen it is on, and switch its own theme.
contextBridge.exposeInMainWorld('table', {
  get: () => ipcRenderer.invoke('player:get'),
  onState: (cb) => ipcRenderer.on('player:state', (_e, state) => cb(state)),
  toggleFullscreen: () => ipcRenderer.invoke('player:fullscreen'),
  // Docked: this window lives on one screen, full screen. Only says whether it is, never anything about the game.
  dockInfo: () => ipcRenderer.invoke('player:dockInfo'),
  onDock: (cb) => ipcRenderer.on('player:dock', (_e, info) => cb(info)),
  toggleDock: () => ipcRenderer.invoke('player:dock'),
  setTheme: (theme) => ipcRenderer.invoke('player:theme', theme),
  // A picture or clip the GM is showing the table, and telling the GM when a clip has finished.
  onMedia: (cb) => ipcRenderer.on('player:media', (_e, media) => cb(media)),
  mediaEnded: (token) => ipcRenderer.send('player:mediaEnded', token),
});
