// Windows版の自動更新を、実際の GitHub のリリースを使って確認する（GitHub Actions のリリース後に実行）。
//   node tests/electron-update.cjs <インストール済みの古い exe> <期待する新しいバージョン>
// 古いバージョンを起動 → 「新しいバージョンがあります」→ 更新する → ダウンロード → 再起動して更新 まで進める。
// インストールが終わったかどうかは、呼び出し側で exe のバージョンを見て確かめる。
const { _electron: electron } = require('playwright-core');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const [exe, expected] = process.argv.slice(2);
const outDir = process.env.SMOKE_OUT || path.join(os.tmpdir(), 'mahjong3d-smoke');
fs.mkdirSync(outDir, { recursive: true });

(async () => {
  const app = await electron.launch({ executablePath: exe, timeout: 60000 });
  // アプリ側の [update] ログもそのまま表示する
  app.process().stdout.on('data', (d) => process.stdout.write(d));
  app.process().stderr.on('data', (d) => process.stderr.write(d));
  const version = await app.evaluate(({ app: a }) => a.getVersion());
  console.log(`起動したバージョン：${version}／期待する新しいバージョン：${expected}`);
  const page = await app.firstWindow();
  await page.waitForSelector('#btn-start', { state: 'visible', timeout: 30000 });

  // 起動して数秒後に GitHub を確認する
  let state = null;
  let last = null;
  for (let i = 0; i < 60; i++) {
    const st = await page.evaluate(() => window.desktop.getUpdateState());
    last = st;
    if (st && ['available', 'latest'].includes(st.status)) { state = st; break; }
    await page.waitForTimeout(1000);
  }
  if (!state) throw new Error(`60秒たっても更新確認が終わりません（最後の状態：${JSON.stringify(last)}）`);
  console.log(`更新確認の結果：${JSON.stringify(state)}`);
  if (state.status !== 'available' || state.version !== expected) throw new Error('新しいバージョンが見つかりません');
  await page.waitForSelector('#update-bar:not(.hidden)');
  console.log(`お知らせ：${await page.textContent('#update-bar .update-title')}`);
  await page.screenshot({ path: path.join(outDir, 'real-update.png') });

  await page.click('#btn-update');
  await page.waitForFunction(() => document.querySelector('#update-bar').dataset.status === 'downloaded', null, { timeout: 300000 });
  console.log('ダウンロード完了');
  await page.screenshot({ path: path.join(outDir, 'real-update-downloaded.png') });
  // ここでアプリが閉じてインストーラーが動く
  await page.click('#btn-update').catch(() => {});
  console.log('「再起動して更新」を押しました');
  setTimeout(() => process.exit(0), 3000);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
