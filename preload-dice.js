const { contextBridge, ipcRenderer } = require('electron');

// The dice pop-out is a remote control, like the soundboard pop-out. It can read the roll history the
// GM window sends, ask for a roll, log a roll to the notes and clear the history. Nothing else.
contextBridge.exposeInMainWorld('roller', {
  get: () => ipcRenderer.invoke('dice:get'),
  onState: (cb) => ipcRenderer.on('dice:state', (_e, state) => cb(state)),
  roll: (expr, times) => ipcRenderer.send('dice:cmd', { type: 'roll', expr, times }),
  notes: (at) => ipcRenderer.send('dice:cmd', { type: 'notes', at }),
  clear: () => ipcRenderer.send('dice:cmd', { type: 'clear' }),
  builder: (open) => ipcRenderer.send('dice:cmd', { type: 'builder', open }),
});
