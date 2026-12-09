const { contextBridge, ipcRenderer } = require('electron');

// The GM window gets two capabilities: calling named data-layer methods in the main process,
// and hearing whether the player window is open.
contextBridge.exposeInMainWorld('dm', {
  call: (method, ...args) => ipcRenderer.invoke('api', method, args),
  onPlayerStatus: (cb) => ipcRenderer.on('player:status', (_e, status) => cb(status)),
  // Soundboard: a button pressed in the pop-out, or a clip that finished on the player view.
  onBoardEvent: (cb) => ipcRenderer.on('board:event', (_e, event) => cb(event)),
  // Dice: a roll asked for in the pop-out dice window.
  onDiceEvent: (cb) => ipcRenderer.on('dice:event', (_e, event) => cb(event)),
  // The window is closing mid-recording: finish the file, then the window closes.
  onRecFinish: (cb) => ipcRenderer.on('rec:finish', () => cb()),
});
