// Windows版だけで使える機能を、画面側（window.desktop）に渡す
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  saveFile: (json, name) => ipcRenderer.invoke('save-file', json, name),
  openFile: () => ipcRenderer.invoke('open-file'),
});
