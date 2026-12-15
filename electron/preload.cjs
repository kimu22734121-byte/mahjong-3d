// Windows版だけで使える機能を、画面側（window.desktop）に渡す
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  saveFile: (json, name) => ipcRenderer.invoke('save-file', json, name),
  openFile: () => ipcRenderer.invoke('open-file'),
  // 新しいバージョンの確認と更新
  getUpdateState: () => ipcRenderer.invoke('update-state'),
  onUpdate: (cb) => ipcRenderer.on('update-status', (_e, state) => cb(state)),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
});
