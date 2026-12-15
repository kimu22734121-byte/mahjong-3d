// セーブデータ（中断中の対局・通算成績・設定）
// ブラウザ内（localStorage）に自動で保存し、ファイルへの書き出し／読み込みもできる。
// Windows版（Electron）では window.desktop 経由でファイル保存ダイアログを使う。
const KEY = 'mahjong3d-save';
const APP_ID = 'mahjong-3d';
const VERSION = 1;

export function emptySave() {
  return {
    app: APP_ID,
    version: VERSION,
    savedAt: null,
    settings: null,
    stats: { games: 0, ranks: [0, 0, 0, 0], totalScore: 0, best: null, rounds: 0, wins: 0, dealIns: 0, riichi: 0 },
    game: null, // 中断中の対局（局の始めの状態）
  };
}

const isInt = (v) => Number.isInteger(v);

// 読み込んだデータを検査して、足りない項目を補う。おかしなデータなら例外
export function normalize(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== APP_ID) throw new Error('麻雀3Dのセーブデータではありません');
  if (!isInt(obj.version) || obj.version > VERSION) throw new Error('新しい版のセーブデータのため読み込めません');
  const base = emptySave();
  const st = { ...base.stats, ...(obj.stats || {}) };
  if (!Array.isArray(st.ranks) || st.ranks.length !== 4 || !st.ranks.every(isInt)) st.ranks = [0, 0, 0, 0];
  for (const k of ['games', 'totalScore', 'rounds', 'wins', 'dealIns', 'riichi']) if (!isInt(st[k])) st[k] = 0;
  if (st.best != null && !isInt(st.best)) st.best = null;
  let game = null;
  const g = obj.game;
  if (g && typeof g === 'object') {
    const ok = Array.isArray(g.scores) && g.scores.length === 4 && g.scores.every(isInt)
      && [g.roundWind, g.kyoku, g.honba, g.sticks].every(isInt)
      && g.kyoku >= 0 && g.kyoku <= 3 && g.roundWind >= 0 && g.roundWind <= 1
      && g.settings && Array.isArray(g.settings.levels) && g.settings.levels.length === 3
      && g.settings.levels.every((l) => isInt(l) && l >= 0 && l <= 4)
      && (g.settings.length === 'tonpu' || g.settings.length === 'hanchan');
    if (!ok) throw new Error('中断中の対局のデータが壊れています');
    game = {
      settings: { aka: g.settings.aka !== false, length: g.settings.length, levels: g.settings.levels.slice() },
      roundWind: g.roundWind, kyoku: g.kyoku, honba: g.honba, sticks: g.sticks, scores: g.scores.slice(),
      riichiCount: isInt(g.riichiCount) ? g.riichiCount : 0,
    };
  }
  const settings = obj.settings && typeof obj.settings === 'object' ? obj.settings : null;
  return { ...base, savedAt: obj.savedAt || null, settings, stats: st, game };
}

export function loadLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalize(JSON.parse(raw)) : emptySave();
  } catch (e) {
    return emptySave();
  }
}

export function saveLocal(data) {
  data.savedAt = new Date().toISOString();
  localStorage.setItem(KEY, JSON.stringify(data));
}

function fileName() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `mahjong3d-save-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

// ファイルに書き出す。保存できたら true
export async function exportFile(data) {
  const json = JSON.stringify({ ...data, savedAt: new Date().toISOString() }, null, 2);
  if (window.desktop && window.desktop.saveFile) {
    return window.desktop.saveFile(json, fileName());
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

// ファイルから読み込む。キャンセルなら null、不正なファイルなら例外
export async function importFile() {
  let text;
  if (window.desktop && window.desktop.openFile) {
    text = await window.desktop.openFile();
  } else {
    text = await new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.addEventListener('change', () => {
        const f = input.files && input.files[0];
        if (!f) { resolve(null); return; }
        f.text().then(resolve, () => resolve(null));
      });
      input.click();
    });
  }
  if (text == null) return null;
  if (text.length > 1_000_000) throw new Error('ファイルが大きすぎます');
  let obj;
  try { obj = JSON.parse(text); } catch (e) { throw new Error('JSON として読めないファイルです'); }
  return normalize(obj);
}
