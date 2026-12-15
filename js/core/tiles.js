// 牌の定義
// kind: 0-8 萬子(1m-9m), 9-17 筒子, 18-26 索子, 27-30 東南西北, 31 白, 32 發, 33 中
export const NUM_KINDS = 34;
export const EAST = 27, SOUTH = 28, WEST = 29, NORTH = 30, HAKU = 31, HATSU = 32, CHUN = 33;

export const suitOf = (k) => (k < 9 ? 0 : k < 18 ? 1 : k < 27 ? 2 : 3);
export const numOf = (k) => (k < 27 ? (k % 9) + 1 : k - 26);
export const isHonor = (k) => k >= 27;
export const isDragon = (k) => k >= 31;
export const isWind = (k) => k >= 27 && k <= 30;
export const isTerminal = (k) => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isYaochu = (k) => isHonor(k) || isTerminal(k);
export const isSimple = (k) => !isYaochu(k);

const SUIT_NAMES = ['萬', '筒', '索'];
const HONOR_NAMES = ['東', '南', '西', '北', '白', '發', '中'];
export const WIND_NAMES = ['東', '南', '西', '北'];

export function kindName(k) {
  if (k >= 27) return HONOR_NAMES[k - 27];
  return numOf(k) + SUIT_NAMES[suitOf(k)];
}

// ドラ表示牌 → ドラ
export function doraOf(ind) {
  if (ind < 27) return Math.floor(ind / 9) * 9 + ((ind % 9) + 1) % 9;
  if (ind <= 30) return 27 + ((ind - 27 + 1) % 4);
  return 31 + ((ind - 31 + 1) % 3);
}

// 136枚の牌を作る。赤ドラありなら 5萬/5筒/5索 の各1枚を赤にする
export function buildTileSet(aka) {
  const tiles = [];
  for (let id = 0; id < 136; id++) {
    const kind = id >> 2;
    const red = !!aka && (kind === 4 || kind === 13 || kind === 22) && (id & 3) === 0;
    tiles.push({ id, kind, red });
  }
  return tiles;
}

export function toCounts(kinds) {
  const c = new Array(NUM_KINDS).fill(0);
  for (const k of kinds) c[k]++;
  return c;
}

export function sortTiles(tiles) {
  return tiles.sort((a, b) => a.kind - b.kind || (b.red ? 1 : 0) - (a.red ? 1 : 0) || a.id - b.id);
}

// 乱数（シード指定可）
export function makeRng(seed) {
  let s = seed >>> 0 || (Math.random() * 2 ** 32) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
