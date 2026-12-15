// Windows版（Electron）の本体。Web版と同じ index.html / js / css をそのまま読み込む。
const {
  app, BrowserWindow, protocol, net, ipcMain, dialog, Menu, shell,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { setupUpdater } = require('./updater.cjs');

const ROOT = path.join(__dirname, '..');
const MAX_SAVE_BYTES = 1_000_000;

// ES モジュールを読み込めるよう、file:// ではなく独自の app:// で配信する
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 800,
    minHeight: 450,
    backgroundColor: '#0b1210',
    title: '麻雀 3D',
    icon: path.join(ROOT, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  Menu.setApplicationMenu(null);
  win.loadURL('app://game/index.html');

  // 外部リンクは既定のブラウザで開く。アプリ内では app:// 以外へ移動しない
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://game/')) e.preventDefault();
  });
  // F11 で全画面の切り替え
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });
}

function fromApp(event) {
  const frame = event.senderFrame;
  return !!frame && frame.url.startsWith('app://game/');
}

function registerIpc() {
  ipcMain.handle('save-file', async (event, json, name) => {
    if (!fromApp(event)) throw new Error('不正な呼び出しです');
    if (typeof json !== 'string' || Buffer.byteLength(json) > MAX_SAVE_BYTES) throw new Error('セーブデータが不正です');
    const safeName = String(name || 'mahjong3d-save.json').replace(/[^\w.-]/g, '_');
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'セーブデータを書き出す',
      defaultPath: path.join(app.getPath('documents'), safeName),
      filters: [{ name: 'セーブデータ (JSON)', extensions: ['json'] }],
    });
    if (canceled || !filePath) return false;
    await fs.writeFile(filePath, json, 'utf8');
    return true;
  });

  ipcMain.handle('open-file', async (event) => {
    if (!fromApp(event)) throw new Error('不正な呼び出しです');
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'セーブデータを読み込む',
      defaultPath: app.getPath('documents'),
      filters: [{ name: 'セーブデータ (JSON)', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (canceled || !filePaths || !filePaths[0]) return null;
    const stat = await fs.stat(filePaths[0]);
    if (stat.size > MAX_SAVE_BYTES) throw new Error('ファイルが大きすぎます');
    return fs.readFile(filePaths[0], 'utf8');
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle('app', (request) => {
      const url = new URL(request.url);
      const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
      if (url.host !== 'game' || !file.startsWith(ROOT + path.sep)) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(file).toString());
    });
    registerIpc();
    const updater = setupUpdater(() => win);
    createWindow();
    win.webContents.once('did-finish-load', () => updater.start());
  });

  app.on('window-all-closed', () => app.quit());
}
