// 起動時に GitHub のリリースを見て、新しいバージョンがあれば画面に知らせる。
// 「更新する」でダウンロードし、終わったらアプリを閉じてインストール → 再起動する。
// ネットにつながっていないときや確認に失敗したときは、何も出さずにそのまま遊べる。
const { app, ipcMain, net } = require('electron');

const CHECK_DELAY_MS = 3000;
const CHECK_TIMEOUT_MS = 15000;

function setupUpdater(getWindow) {
  let state = { status: 'idle', current: app.getVersion() };
  let updater = null;

  const send = (patch) => {
    state = { ...state, ...patch };
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send('update-status', state);
  };
  const log = (...a) => console.log('[update]', ...a);

  // 動作確認用：MAHJONG3D_FAKE_UPDATE=1.2.3 のとき、実際の通信をせず更新の流れだけ再現する
  const fake = process.env.MAHJONG3D_FAKE_UPDATE;

  function getUpdater() {
    if (updater) return updater;
    // electron-updater は読み込むだけで設定を読むので、必要になってから読み込む
    ({ autoUpdater: updater } = require('electron-updater'));
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.logger = { info: log, warn: log, error: log, debug: () => {} };
    updater.on('update-available', (info) => send({ status: 'available', version: info.version }));
    updater.on('update-not-available', () => send({ status: 'latest' }));
    updater.on('download-progress', (p) => send({ status: 'downloading', percent: Math.round(p.percent || 0) }));
    updater.on('update-downloaded', () => send({ status: 'downloaded' }));
    updater.on('error', (e) => {
      log('error', e && e.message);
      // 確認中の失敗は黙って飛ばす。ダウンロード中の失敗だけ画面に出す
      if (state.status === 'downloading') send({ status: 'error', message: 'ダウンロードに失敗しました' });
      else send({ status: 'idle' });
    });
    return updater;
  }

  async function check() {
    if (fake) {
      send({ status: 'available', version: fake });
      return;
    }
    // 開発中（npm run desktop）は確認しない
    if (!app.isPackaged) return;
    if (!net.isOnline()) {
      log('offline: skip');
      return;
    }
    send({ status: 'checking' });
    try {
      await Promise.race([
        getUpdater().checkForUpdates(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS)),
      ]);
    } catch (e) {
      log('check failed:', e && e.message);
      if (state.status === 'checking') send({ status: 'idle' });
    }
  }

  async function download() {
    if (state.status !== 'available' && state.status !== 'error') return;
    if (fake) {
      for (let p = 0; p <= 100; p += 20) {
        send({ status: 'downloading', percent: p });
        await new Promise((r) => setTimeout(r, 150));
      }
      send({ status: 'downloaded' });
      return;
    }
    send({ status: 'downloading', percent: 0 });
    try {
      await getUpdater().downloadUpdate();
    } catch (e) {
      log('download failed:', e && e.message);
      send({ status: 'error', message: 'ダウンロードに失敗しました' });
    }
  }

  function install() {
    if (state.status !== 'downloaded') return;
    if (fake) {
      send({ status: 'installing' });
      return;
    }
    // サイレントでインストールして、終わったら起動し直す
    setImmediate(() => getUpdater().quitAndInstall(true, true));
  }

  const fromApp = (event) => !!event.senderFrame && event.senderFrame.url.startsWith('app://game/');
  ipcMain.handle('update-state', (event) => (fromApp(event) ? state : null));
  ipcMain.handle('update-download', (event) => { if (fromApp(event)) download(); });
  ipcMain.handle('update-install', (event) => { if (fromApp(event)) install(); });

  return {
    // 画面の読み込みが終わってから少し待って確認する（起動を遅らせない）
    start() { setTimeout(check, fake ? 500 : CHECK_DELAY_MS); },
  };
}

module.exports = { setupUpdater };
