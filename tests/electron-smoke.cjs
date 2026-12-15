// Windows版（Electron）の起動確認。
//   node tests/electron-smoke.cjs <アプリの実行ファイル> [アプリのフォルダ]
// 開発中は: node tests/electron-smoke.cjs node_modules/electron/dist/electron .
// 確認すること：Web版と同じ画面が出る／ダウンロードボタンが出ない／外部へ通信しない（オフラインで動く）／
// 対局が始まる／セーブデータの書き出し・読み込み・不正ファイルの拒否・つづきから／
// 新しいバージョンのお知らせ → ダウンロード → 再起動して更新（MAHJONG3D_FAKE_UPDATE で通信なしに再現）
const { _electron: electron } = require('playwright-core');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const [exe, appDir] = process.argv.slice(2);
const outDir = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'mahjong3d-smoke');
fs.mkdirSync(outDir, { recursive: true });
const savePath = path.join(outDir, 'save.json');

function check(cond, msg) {
  if (!cond) throw new Error(`NG: ${msg}`);
  console.log(`OK: ${msg}`);
}

(async () => {
  const args = [];
  if (appDir) args.push(appDir);
  if (process.platform === 'linux') args.push('--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  const app = await electron.launch({ executablePath: exe, args, timeout: 60000 });
  const version = await app.evaluate(({ app: a }) => a.getVersion());
  console.log(`バージョン ${version}`);
  const page = await app.firstWindow();
  const external = [];
  const errors = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!/^(app|data|blob):/.test(u)) external.push(u);
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.waitForSelector('#btn-start', { state: 'visible', timeout: 30000 });
  await page.waitForTimeout(3000);
  const info = await page.evaluate(() => ({
    url: location.href,
    desktop: !!(window.desktop && window.desktop.isDesktop),
    dl: getComputedStyle(document.querySelector('#btn-download')).display,
    fonts: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))].sort().join(', '),
  }));
  check(info.url === 'app://game/index.html', `アプリ内の画面を表示（${info.url}）`);
  check(info.desktop, 'Windows版として動作');
  check(info.dl === 'none', 'ダウンロードボタンは非表示');
  check(info.fonts === 'Noto Sans JP, Noto Serif JP', `同梱フォントを読み込み（${info.fonts}）`);
  await page.screenshot({ path: path.join(outDir, 'title.png') });

  // 保存ダイアログを差し替えて、決まった場所に書き出す
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
  }, savePath);

  await page.click('#btn-start');
  await page.waitForFunction(() => window.__mj.game && window.__mj.game.players[0].hand.length >= 13, null, { timeout: 30000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(outDir, 'game.png') });
  const auto = await page.evaluate(() => window.__mj.save.game);
  check(auto && auto.kyoku === 0, '局の始めに自動保存');

  await page.evaluate(() => location.reload());
  await page.waitForSelector('#btn-continue', { state: 'visible', timeout: 30000 });
  check(true, '「つづきから」を表示');

  await page.click('#btn-savedata');
  await page.click('#btn-export');
  await page.waitForTimeout(1000);
  const saved = JSON.parse(fs.readFileSync(savePath, 'utf8'));
  check(saved.app === 'mahjong-3d' && saved.game, 'ファイルに書き出し');

  saved.stats.games = 5;
  saved.stats.ranks = [2, 1, 1, 1];
  fs.writeFileSync(savePath, JSON.stringify(saved));
  await page.click('#btn-import');
  await page.waitForTimeout(1000);
  const st = await page.evaluate(() => window.__mj.save.stats);
  check(st.games === 5, 'ファイルから読み込み');

  fs.writeFileSync(savePath, '{"app":"something-else"}');
  await page.click('#btn-import');
  await page.waitForTimeout(800);
  const toast = await page.textContent('#toast');
  check(toast.includes('読み込めませんでした'), `不正なファイルを拒否（${toast}）`);

  await page.click('#btn-savedata-close');
  await page.click('#btn-continue');
  await page.waitForFunction(() => window.__mj.game && window.__mj.game.players[0].hand.length >= 13, null, { timeout: 30000 });
  check(true, '「つづきから」で再開');

  check(external.length === 0, `外部への通信なし${external.length ? `: ${external.join(', ')}` : ''}`);
  check(errors.length === 0, `画面のエラーなし${errors.length ? `: ${errors.join(' / ')}` : ''}`);
  const realUpdate = await page.evaluate(() => window.desktop.getUpdateState());
  console.log(`起動時の更新確認：${realUpdate.status}${realUpdate.version ? ` (${realUpdate.version})` : ''}`);
  await app.close();

  // 新しいバージョンがあるときの流れ（実際のダウンロード・インストールはしない）
  const app2 = await electron.launch({
    executablePath: exe, args, timeout: 60000, env: { ...process.env, MAHJONG3D_FAKE_UPDATE: '9.9.9' },
  });
  const page2 = await app2.firstWindow();
  page2.on('pageerror', (e) => errors.push(e.message));
  await page2.waitForSelector('#update-bar:not(.hidden)', { timeout: 30000 });
  const t1 = await page2.textContent('#update-bar .update-title');
  check(t1.includes('新しいバージョン') && t1.includes('9.9.9'), `お知らせを表示（${t1}）`);
  check((await page2.textContent('#btn-update')) === '更新する', '「更新する」ボタン');
  await page2.screenshot({ path: path.join(outDir, 'update.png') });
  await page2.click('#btn-update');
  await page2.waitForFunction(() => document.querySelector('#update-bar').dataset.status === 'downloaded', null, { timeout: 15000 });
  check((await page2.textContent('#btn-update')) === '再起動して更新', 'ダウンロード後に「再起動して更新」');
  await page2.click('#btn-update');
  await page2.waitForFunction(() => document.querySelector('#update-bar').dataset.status === 'installing', null, { timeout: 5000 });
  check(true, '更新を開始');
  check(errors.length === 0, `画面のエラーなし${errors.length ? `: ${errors.join(' / ')}` : ''}`);
  await app2.close();
  console.log('すべて OK');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
