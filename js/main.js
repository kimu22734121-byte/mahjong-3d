// 起動・画面の切り替え・ゲームと表示の接続
import { Game } from './core/game.js';
import { CpuController, LEVEL_NAMES } from './core/ai.js';
import { WIND_NAMES, sortTiles } from './core/tiles.js';
import { Table3D } from './view/table.js';
import { buildFaceCanvases, loadTileFont } from './view/textures.js';
import { UI } from './view/ui.js';
import { Sound } from './view/audio.js';
import { Music } from './view/music.js';
import * as Save from './save.js';
import { HumanController } from './view/human.js';
import { setupUpdateBar } from './view/update.js';

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 設定 ----------
const DEFAULTS = { length: 'hanchan', aka: true, levels: [2, 2, 2], sound: true, bgm: true, river: 'player', riverV: 2, tiles: 'white' };
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('mahjong3d-settings') || '{}');
    // 河の向きの最初の設定を「打った人向き」に戻したので、前の版で保存された値は使わない
    if (s.riverV !== 2) { delete s.river; s.riverV = 2; }
    if (s.tiles !== 'white' && s.tiles !== 'black') delete s.tiles;
    return { ...DEFAULTS, ...s, levels: Array.isArray(s.levels) && s.levels.length === 3 ? s.levels : DEFAULTS.levels };
  } catch (e) { return { ...DEFAULTS }; }
}
const settings = loadSettings();
const saveSettings = () => localStorage.setItem('mahjong3d-settings', JSON.stringify(settings));

// テスト用：URL の ?seed=123 で牌山を固定、?fast=1 で CPU を速く
const params = new URLSearchParams(location.search);

let table, ui, sound, music, faces, faceUrls;
let saveData = Save.loadLocal();
// Windows版（Electron）では preload が window.desktop を用意する
const isDesktop = !!(window.desktop && window.desktop.isDesktop);
if (isDesktop) document.documentElement.classList.add('is-desktop');
let game = null;

async function init() {
  await loadTileFont();
  faces = buildFaceCanvases(settings.tiles);
  faceUrls = new Map([...faces].map(([k, c]) => [k, c.toDataURL()]));
  sound = new Sound();
  sound.setVolume(settings.sound ? 0.8 : 0);
  music = new Music(sound);
  music.setEnabled(settings.bgm);
  // ブラウザは最初の操作まで音を出せないので、最初のタップ/クリックで鳴らし始める
  const unlock = () => {
    try { sound.unlock(); music.resume(); } catch (e) { console.warn('音声を初期化できませんでした', e); }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  // Windows版は自動再生が許可されているので、起動直後から鳴らす
  if (isDesktop) unlock();
  // Windows版：新しいバージョンのお知らせ
  if (isDesktop) setupUpdateBar(window.desktop);
  document.addEventListener('visibilitychange', () => {
    if (!sound.ctx) return;
    if (document.hidden) sound.ctx.suspend(); else sound.ctx.resume();
  });
  try {
    table = new Table3D($('#stage'), faces);
  } catch (e) {
    $('#loading').textContent = 'この環境では 3D 表示（WebGL）が使えないため起動できません。グラフィックスのドライバーを更新するか、別のブラウザ／パソコンでお試しください。';
    $('#loading').classList.add('error');
    throw e;
  }
  ui = new UI(faceUrls, sound);
  table.onLand = (kind) => sound.play(kind === 'draw' ? 'draw' : kind === 'discard' ? 'discard' : 'call');
  table.riverToMe = settings.river !== 'player';
  currentTheme = settings.tiles;
  table.setTileTheme(settings.tiles);
  document.documentElement.dataset.tiles = settings.tiles;
  setupSettingsUI();
  setupTitle();
  setupInput();
  showTitle();
  $('#loading').classList.add('hidden');
  window.__mj = { get game() { return game; }, get save() { return saveData; }, table, ui, music, start: startGame };
}

// ---------- タイトル ----------
function setupTitle() {
  const deco = $('.title-tiles');
  const picks = [['31', '8%', '18%', '-14deg'], ['33', '84%', '12%', '12deg'], ['4r', '4%', '68%', '8deg'], ['27', '88%', '64%', '-10deg'], ['18', '20%', '88%', '18deg'], ['13r', '58%', '90%', '-6deg']];
  for (const [k, x, y, r] of picks) {
    const img = document.createElement('img');
    img.src = faceUrls.get(k);
    img.dataset.key = k;
    img.style.left = x; img.style.top = y;
    img.style.setProperty('--r', r);
    img.style.animationDelay = `${Math.random() * -6}s`;
    deco.appendChild(img);
  }
  $('#btn-start').addEventListener('click', () => { sound.unlock(); sound.play('button'); startGame(null); });
  $('#btn-continue').addEventListener('click', () => {
    sound.unlock(); sound.play('button');
    if (saveData.game) startGame(saveData.game);
  });
  $('#btn-settings').addEventListener('click', () => { sound.unlock(); sound.play('button'); openSettings(); });
  $('#btn-savedata').addEventListener('click', () => { sound.unlock(); sound.play('button'); openSaveData(); });
  $('#btn-savedata-close').addEventListener('click', () => { sound.play('button'); $('#savedata').classList.add('hidden'); });
  $('#btn-export').addEventListener('click', async () => {
    sound.play('button');
    try {
      saveData.settings = { ...settings };
      const ok = await Save.exportFile(saveData);
      if (ok) ui.toast('セーブデータを書き出しました');
    } catch (e) {
      ui.toast(`書き出せませんでした：${e.message}`, 3000);
    }
  });
  $('#btn-import').addEventListener('click', async () => {
    sound.play('button');
    try {
      const data = await Save.importFile();
      if (!data) return;
      saveData = data;
      if (data.settings) applySettings(data.settings);
      Save.saveLocal(saveData);
      renderSaveData();
      updateTitleButtons();
      titleSummary();
      ui.toast('セーブデータを読み込みました');
    } catch (e) {
      ui.toast(`読み込めませんでした：${e.message}`, 3500);
    }
  });
}

function applySettings(s) {
  if (s.length === 'tonpu' || s.length === 'hanchan') settings.length = s.length;
  if (typeof s.aka === 'boolean') settings.aka = s.aka;
  if (typeof s.sound === 'boolean') settings.sound = s.sound;
  if (typeof s.bgm === 'boolean') settings.bgm = s.bgm;
  if (s.river === 'me' || s.river === 'player') settings.river = s.river;
  if (s.tiles === 'white' || s.tiles === 'black') settings.tiles = s.tiles;
  if (Array.isArray(s.levels) && s.levels.length === 3 && s.levels.every((l) => Number.isInteger(l) && l >= 0 && l <= 4)) settings.levels = s.levels.slice();
  saveSettings();
  sound.setVolume(settings.sound ? 0.8 : 0);
  music.setEnabled(settings.bgm);
  applyRiverFacing();
  applyTileTheme();
  refreshSettingsUI();
}

function updateTitleButtons() {
  $('#btn-continue').classList.toggle('hidden', !saveData.game);
  $('#btn-start').textContent = saveData.game ? 'はじめから' : 'スタート';
}

function roundName(g) {
  return `${WIND_NAMES[g.roundWind]}${['一', '二', '三', '四'][g.kyoku]}局${g.honba ? ` ${g.honba}本場` : ''}`;
}

function renderSaveData() {
  const st = saveData.stats;
  const box = $('#savedata .save-body');
  const g = saveData.game;
  const avg = st.games ? (st.ranks.reduce((a, n, i) => a + n * (i + 1), 0) / st.games).toFixed(2) : '-';
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  const gameHtml = g
    ? `<dl>${row('対局', `${g.settings.length === 'tonpu' ? '東風戦' : '半荘戦'}・赤${g.settings.aka ? 'あり' : 'なし'}`)}
        ${row('再開する局', roundName(g))}
        ${g.scores.map((v, i) => row(i === 0 ? 'あなた' : `CPU${i}（${LEVEL_NAMES[g.settings.levels[i - 1]]}）`, `${v}点`)).join('')}</dl>`
    : '<div class="empty">中断中の対局はありません</div>';
  box.innerHTML = `
    <div class="save-box"><h3>通算成績</h3><dl>
      ${row('対局数', `${st.games}回`)}
      ${row('1位 / 2位 / 3位 / 4位', st.ranks.join(' / '))}
      ${row('平均順位', avg)}
      ${row('最高得点', st.best == null ? '-' : `${st.best}点`)}
      ${row('和了 / 放銃（局数）', `${st.wins} / ${st.dealIns}（${st.rounds}局）`)}
      ${row('リーチ', `${st.riichi}回`)}
    </dl></div>
    <div class="save-box"><h3>中断中の対局</h3>${gameHtml}</div>`;
}

function openSaveData() {
  renderSaveData();
  $('#savedata').classList.remove('hidden');
}

function titleSummary() {
  const lv = settings.levels.map((l, i) => `CPU${i + 1}:${LEVEL_NAMES[l]}`).join('　');
  $('#title-summary').textContent = `${settings.length === 'tonpu' ? '東風戦' : '半荘戦'}　赤ドラ${settings.aka ? 'あり' : 'なし'}　${lv}`;
}

function showTitle() {
  $('#hud').classList.add('hidden');
  $('#title').classList.remove('hidden', 'fade');
  titleSummary();
  updateTitleButtons();
  // 背景で卓をゆっくり回す
  const demo = new Game({ ...settings, seed: 7 }, [], {});
  demo.setupRound();
  for (const p of demo.players) {
    for (let i = 0; i < 7 + p.seat; i++) {
      const t = p.hand.splice(Math.floor(Math.random() * p.hand.length), 1)[0];
      p.discards.push({ tile: t, riichi: i === 4 && p.seat === 2, taken: false });
      p.hand.push(demo.wall.shift());
    }
    sortTiles(p.hand);
  }
  table.setTiles(demo.tiles);
  table.myHandIds = new Set();
  table.orbit = true;
  music.duck(false);
  music.play('title');
  table.drawPanel(panelInfo(demo, -1));
  table.layout(demo, { instant: true });
}

// ---------- 設定画面 ----------
let refreshSettingsUI = () => {};
// 牌のデザイン（白・黒）を切り替える：3D の牌、画面の牌の画像、タイトルの飾りをすべて描き直す
let currentTheme = null;
function applyTileTheme() {
  if (!table || currentTheme === settings.tiles) return;
  currentTheme = settings.tiles;
  buildFaceCanvases(settings.tiles, faces);
  for (const [k, c] of faces) faceUrls.set(k, c.toDataURL());
  table.setTileTheme(settings.tiles);
  document.querySelectorAll('.title-tiles img[data-key]').forEach((img) => { img.src = faceUrls.get(img.dataset.key); });
  document.documentElement.dataset.tiles = settings.tiles;
  // 左上のドラ表示も描き直す
  const box = document.querySelector('#mode-label .mode-dora');
  if (box) box.dataset.key = '';
  if (game) refresh();
}

// 相手の捨て牌を自分向きに置くかどうか
function applyRiverFacing() {
  if (!table) return;
  table.riverToMe = settings.river !== 'player';
  currentTheme = settings.tiles;
  table.setTileTheme(settings.tiles);
  document.documentElement.dataset.tiles = settings.tiles;
  if (table.lastGame) table.layout(table.lastGame, { fast: true });
}
function setupSettingsUI() {
  document.querySelectorAll('.cpu-row .level').forEach((el) => {
    LEVEL_NAMES.forEach((n, i) => {
      const b = document.createElement('button');
      b.dataset.value = String(i);
      b.textContent = n;
      el.appendChild(b);
    });
  });
  const refresh = refreshSettingsUI = () => {
    document.querySelectorAll('.seg[data-key]').forEach((seg) => {
      const v = String(settings[seg.dataset.key]);
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.value === v));
    });
    document.querySelectorAll('.cpu-row').forEach((row) => {
      const v = String(settings.levels[+row.dataset.cpu]);
      row.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.value === v));
    });
  };
  document.querySelectorAll('.seg[data-key] button').forEach((b) => {
    b.addEventListener('click', () => {
      const key = b.parentElement.dataset.key;
      const v = b.dataset.value;
      settings[key] = v === 'true' ? true : v === 'false' ? false : v;
      if (key === 'sound') { sound.setVolume(settings.sound ? 0.8 : 0); }
      if (key === 'bgm') { sound.unlock(); music.setEnabled(settings.bgm); music.resume(); }
      if (key === 'river') applyRiverFacing();
      if (key === 'tiles') applyTileTheme();
      sound.play('button');
      saveSettings();
      refresh();
    });
  });
  document.querySelectorAll('.cpu-row button').forEach((b) => {
    b.addEventListener('click', () => {
      settings.levels[+b.closest('.cpu-row').dataset.cpu] = +b.dataset.value;
      sound.play('button');
      saveSettings();
      refresh();
    });
  });
  $('#btn-settings-close').addEventListener('click', () => {
    sound.play('button');
    $('#settings').classList.add('hidden');
    titleSummary();
  });
  $('#menu-btn').addEventListener('click', () => { sound.play('button'); refresh(); $('#menu').classList.remove('hidden'); });
  $('#btn-menu-close').addEventListener('click', () => { sound.play('button'); $('#menu').classList.add('hidden'); });
  // 進み具合は局の始めに自動保存されているので、読み込み直せばタイトルに戻れる
  $('#btn-quit').addEventListener('click', () => { location.reload(); });
  refresh();
}

function openSettings() {
  $('#settings').classList.remove('hidden');
}

// ---------- 入力 ----------
let human = null;

function pickHand(e) {
  if (!game) return null;
  const ids = game.players[0].hand.map((t) => t.id);
  let id = table.pick(e.clientX, e.clientY, ids);
  if (id != null) return id;
  // 指で押しやすいよう、手牌の列の近くなら一番近い牌を選ぶ
  let best = null, bestD = Infinity;
  const rect = table.canvas.getBoundingClientRect();
  for (const tid of ids) {
    const ent = table.tiles.get(tid);
    if (!ent || !ent.target) continue;
    const p = table.project(ent.target.pos);
    const dx = Math.abs(p.x - e.clientX), dy = Math.abs(p.y - e.clientY);
    if (dy < rect.height * 0.12 && dx < rect.width * 0.03 && dx < bestD) { bestD = dx; best = tid; }
  }
  return best;
}

function setupInput() {
  const cv = table.canvas;
  cv.addEventListener('pointermove', (e) => {
    if (!game || e.pointerType !== 'mouse') return;
    const id = pickHand(e);
    if (id !== table.hoverId) {
      table.hoverId = id;
      table.highlightKind = id != null ? game.tiles[id].kind : null;
      table.layout(game, { fast: true });
    }
  });
  cv.addEventListener('pointerleave', () => {
    if (!game) return;
    table.hoverId = null;
    table.highlightKind = null;
    table.layout(game, { fast: true });
  });
  cv.addEventListener('pointerup', (e) => {
    if (!game || !human) return;
    sound.unlock();
    const id = pickHand(e);
    if (e.pointerType === 'mouse') {
      if (id != null) human.onTilePicked(id);
      return;
    }
    // タッチ：1回目で選択（持ち上げ）、同じ牌をもう一度タップで切る
    if (id == null) {
      if (table.selectedId != null) { table.selectedId = null; table.highlightKind = null; table.layout(game, { fast: true }); }
      return;
    }
    if (table.selectedId === id && human.allowed.has(id)) {
      human.onTilePicked(id);
      return;
    }
    table.selectedId = id;
    table.highlightKind = game.tiles[id].kind;
    sound.play('select');
    table.layout(game, { fast: true });
  });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- 対局 ----------
function panelInfo(g, turn) {
  const rw = WIND_NAMES[g.roundWind] || '東';
  return {
    roundLabel: `${rw}${['一', '二', '三', '四'][g.kyoku]}局`,
    remaining: g.remaining,
    honba: g.honba,
    sticks: g.sticks,
    turn,
    seats: g.players.map((p) => ({
      wind: g.seatWind(p.seat) - 27, score: p.score, dealer: p.seat === g.dealer, riichi: !!p.riichi,
    })),
  };
}

let turnSeat = -1;
function refresh() {
  table.drawPanel(panelInfo(game, turnSeat));
  ui.updateSeats(game, turnSeat);
  table.myHandIds = new Set(game.players[0].hand.map((t) => t.id));
  // 左上にもドラ表示牌を出す（お手本と同じ位置）
  const box = $('#mode-label .mode-dora');
  const key = game.doraIndicators.map((t) => t.id).join();
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.innerHTML = '';
    for (let i = 0; i < 5; i++) box.appendChild(ui.tileImg(game.doraIndicators[i] || null));
  }
}

const ANNOUNCE = {
  riichi: { text: 'リーチ', color: 'gold', size: 'big', sound: 'riichi', shake: 0.35, wait: 900 },
  ron: { text: 'ロン', color: 'red', size: 'big', sound: 'win', shake: 0.8, wait: 1100 },
  tsumo: { text: 'ツモ', color: 'red', size: 'big', sound: 'win', shake: 0.8, wait: 1100 },
  pon: { text: 'ポン', color: 'gold', size: 'mid', sound: 'call', wait: 350 },
  chi: { text: 'チー', color: 'blue', size: 'mid', sound: 'call', wait: 350 },
  kan: { text: 'カン', color: 'gold', size: 'mid', sound: 'call', wait: 450 },
  ryukyoku: { text: '流局', color: 'blue', size: 'big', sound: 'ryukyoku', wait: 1000 },
};

function announcePos(seat, big) {
  if (seat == null) return {};
  const p = table.project(table.seatAnchor(seat));
  const cx = window.innerWidth / 2, cy = window.innerHeight * 0.45;
  // 大きい文字は中央寄りに
  const k = big ? 0.45 : 1;
  return { x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k };
}

const hooks = {
  async gameStart(g) {
    $('#mode-label .mode-text').textContent = `四人・${g.settings.length === 'tonpu' ? '東風戦' : '半荘戦'}${g.settings.aka ? '・赤あり' : ''}`;
  },
  async roundStart(g) {
    turnSeat = g.dealer;
    // 局の始めの状態を自動保存（中断しても「つづきから」で再開できる）
    saveData.game = { ...g.snapshot() };
    saveData.settings = { ...settings };
    Save.saveLocal(saveData);
    table.openSeats = null;
    music.duck(false);
    music.play('game');
    refresh();
    // 牌を全部山に並べてから、4枚ずつ配る
    table.dealStage = 0;
    await table.layout(g, { instant: true });
    const label = `${WIND_NAMES[g.roundWind]}${['一', '二', '三', '四'][g.kyoku]}局`;
    ui.announce(g.honba ? `${label} ${g.honba}本場` : label, { size: 'mid', color: 'blue', duration: 1400 });
    await sleep(params.get('fast') ? 100 : 700);
    for (let st = 1; st <= 4; st++) {
      table.dealStage = st;
      await table.layout(g, { deal: true });
    }
    table.dealStage = null;
    await table.layout(g, { fast: true });
  },
  async draw(g, seat, tile) {
    turnSeat = seat;
    refresh();
    await table.layout(g, { draw: tile.id });
  },
  async discard(g, seat, tile) {
    table.selectedId = null;
    refresh();
    await table.layout(g, { discard: tile.id });
  },
  async call(g, seat, meld) {
    turnSeat = seat;
    refresh();
    await table.layout(g, { call: meld.tiles.map((t) => t.id) });
  },
  async doraReveal(g) { await table.layout(g); },
  async riichiDeposit() { refresh(); },
  async announce(g, seat, kind) {
    const a = ANNOUNCE[kind];
    if (!a) return;
    ui.announce(a.text, { ...announcePos(seat, a.size === 'big'), size: a.size, color: a.color, duration: a.size === 'big' ? 1400 : 900 });
    sound.play(a.sound);
    if (a.shake) table.shake(a.shake);
    if (kind === 'riichi') music.play('riichi');
    if (kind === 'riichi' && seat === 0) { saveData.stats.riichi++; Save.saveLocal(saveData); }
    await sleep(a.wait);
  },
  async roundEnd(g, info) {
    turnSeat = -1;
    // 和了者・聴牌者の手牌を開く
    const open = new Set();
    if (info.winners) for (const w of info.winners) open.add(w.seat);
    if (info.tenpai) info.tenpai.forEach((t, s) => t && open.add(s));
    table.openSeats = open;
    const st = saveData.stats;
    st.rounds++;
    if (info.winners && info.winners.some((w) => w.seat === 0)) st.wins++;
    if (info.type === 'ron' && info.from === 0) st.dealIns++;
    Save.saveLocal(saveData);
    await table.layout(g);
    await sleep(900);
    refresh();
    music.duck(true);
    await ui.showResult(g, info);
  },
  async gameEnd(g, ranking) {
    const st = saveData.stats;
    const myScore = g.players[0].score;
    st.games++;
    st.ranks[ranking.indexOf(0)]++;
    st.totalScore += myScore;
    st.best = st.best == null ? myScore : Math.max(st.best, myScore);
    saveData.game = null;
    Save.saveLocal(saveData);
    refresh();
    await ui.showFinal(g, ranking);
  },
};

async function startGame(resume) {
  $('#title').classList.add('fade');
  setTimeout(() => $('#title').classList.add('hidden'), 600);
  $('#hud').classList.remove('hidden');
  table.orbit = false;
  const delay = params.get('fast') ? 0.15 : 1;
  const seed = params.get('seed') ? +params.get('seed') : undefined;
  human = new HumanController(ui, table, sound);
  // 再開時は中断した対局のルールと CPU の強さを使う
  const rule = resume ? resume.settings : { aka: settings.aka, length: settings.length, levels: settings.levels.slice() };
  const ctrls = [human, ...rule.levels.map((lv) => new CpuController(lv, { delay }))];
  if (params.get('auto')) ctrls[0] = new CpuController(3, { delay });
  game = new Game({ ...rule, seed, resume }, ctrls, hooks);
  table.setTiles(game.tiles);
  try {
    await game.run();
  } catch (err) {
    console.error(err);
    ui.toast('エラーが発生しました');
  }
  game = null;
  showTitle();
}

init();
