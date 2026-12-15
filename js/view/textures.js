// キャンバスで描くテクスチャ（牌の絵柄・フェルト・木目）
export const FACE_W = 256;
export const FACE_H = 344;
export const TILE_FONT = '"Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", "YuMincho", serif';

// 牌のデザイン：白（白地に濃い色）と黒（黒地に白・明るい色）
export const TILE_THEMES = {
  white: {
    ink: '#16233f', red: '#c4262e', green: '#1f7a45', blue: '#1c4f9c', bg: '#f7f4ec',
    grad: ['#fbf9f3', '#f1ede2'], haku: '#3d7fd0', eye: '#16233f', body: '#f7f4ec',
  },
  black: {
    ink: '#f4f1e8', red: '#ff5b5f', green: '#41d68a', blue: '#62b1ff', bg: '#17191e',
    grad: ['#23262d', '#121418'], haku: '#9cccff', eye: '#17191e', body: '#2a2d34',
  },
};
let INK, RED, GREEN, BLUE, FACE_BG, THEME;
function useTheme(name) {
  THEME = TILE_THEMES[name] || TILE_THEMES.white;
  ({ ink: INK, red: RED, green: GREEN, blue: BLUE, bg: FACE_BG } = THEME);
}
useTheme('white');
// 牌の本体（白い部分）の色
export const tileBodyColor = (name) => (TILE_THEMES[name] || TILE_THEMES.white).body;

const KANJI_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

export async function loadTileFont() {
  if (!document.fonts || !document.fonts.load) return;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('900 120px "Noto Serif JP"', '萬東南西北發中一二三四五六七八九伍'),
        document.fonts.load('900 40px "Noto Sans JP"', 'リーチロンツモ'),
      ]),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  } catch (e) { /* フォントがなくても続行 */ }
}

function faceBase(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, FACE_H);
  g.addColorStop(0, THEME.grad[0]);
  g.addColorStop(1, THEME.grad[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FACE_W, FACE_H);
}

function text(ctx, str, x, y, size, color, weight = 900) {
  ctx.font = `${weight} ${size}px ${TILE_FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 同じ色でふちを描いて、文字を少し太くする（離れた河の牌でも読みやすく）
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.045;
  ctx.strokeText(str, x, y);
  ctx.fillText(str, x, y);
}

// 筒子の丸
function circle(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = FACE_BG;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.fill();
  // 花びら状の切れ込み
  ctx.strokeStyle = FACE_BG;
  ctx.lineWidth = r * 0.07;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25);
    ctx.lineTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
    ctx.stroke();
  }
  ctx.fillStyle = FACE_BG;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function pinLayout(n) {
  const cx = FACE_W / 2, cy = FACE_H / 2;
  const B = BLUE, G = GREEN, R = RED;
  switch (n) {
    case 1: return [[cx, cy, 92, 'one']];
    case 2: return [[cx, cy - 72, 54, G], [cx, cy + 72, 54, B]];
    case 3: return [[cx - 66, cy - 98, 44, B], [cx, cy, 44, R], [cx + 66, cy + 98, 44, G]];
    case 4: return [[cx - 56, cy - 68, 46, B], [cx + 56, cy - 68, 46, G], [cx - 56, cy + 68, 46, G], [cx + 56, cy + 68, 46, B]];
    case 5: return [[cx - 64, cy - 92, 40, B], [cx + 64, cy - 92, 40, G], [cx, cy, 40, R], [cx - 64, cy + 92, 40, G], [cx + 64, cy + 92, 40, B]];
    case 6: return [[cx - 56, cy - 100, 36, G], [cx + 56, cy - 100, 36, G],
      [cx - 56, cy + 6, 36, R], [cx + 56, cy + 6, 36, R], [cx - 56, cy + 100, 36, R], [cx + 56, cy + 100, 36, R]];
    case 7: return [[cx - 70, cy - 118, 30, G], [cx, cy - 92, 30, G], [cx + 70, cy - 66, 30, G],
      [cx - 54, cy + 14, 32, R], [cx + 54, cy + 14, 32, R], [cx - 54, cy + 104, 32, R], [cx + 54, cy + 104, 32, R]];
    case 8: {
      const a = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) a.push([cx + (j ? 52 : -52), cy - 117 + i * 78, 33, B]);
      return a;
    }
    case 9: {
      const a = [];
      const cols = [B, R, G];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) a.push([cx + (j - 1) * 74, cy + (i - 1) * 100, 33, cols[i]]);
      return a;
    }
    default: return [];
  }
}

function drawPin(ctx, n, red) {
  for (const [x, y, r, col] of pinLayout(n)) {
    if (col === 'one') {
      // 一筒：多重の大きな丸
      ctx.save();
      ctx.translate(x, y);
      const rings = [[r, GREEN], [r * 0.86, FACE_BG], [r * 0.8, RED], [r * 0.62, FACE_BG], [r * 0.55, BLUE], [r * 0.36, FACE_BG], [r * 0.3, RED], [r * 0.12, FACE_BG]];
      for (const [rr, c] of rings) { ctx.fillStyle = red ? (c === FACE_BG ? c : RED) : c; ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = FACE_BG; ctx.lineWidth = 5;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.64, Math.sin(a) * r * 0.64); ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78); ctx.stroke();
      }
      ctx.restore();
    } else circle(ctx, x, y, r, red ? RED : col);
  }
}

// 索子の棒
function stick(ctx, x, y, h, color) {
  const w = 22;
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, color);
  g.addColorStop(0.45, shade(color, 1.35));
  g.addColorStop(1, shade(color, 0.75));
  ctx.fillStyle = g;
  roundRect(ctx, -w / 2, -h / 2, w, h, 9);
  ctx.fill();
  ctx.fillStyle = FACE_BG;
  ctx.fillRect(-w / 2, -2.5, w, 5);
  ctx.fillStyle = shade(color, 0.7);
  ctx.fillRect(-w / 2 - 2, -h / 2 + 6, w + 4, 4);
  ctx.fillRect(-w / 2 - 2, h / 2 - 10, w + 4, 4);
  ctx.fillRect(-w / 2 - 2, -7, w + 4, 3);
  ctx.fillRect(-w / 2 - 2, 4, w + 4, 3);
  ctx.restore();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSou(ctx, n, red) {
  const cx = FACE_W / 2, cy = FACE_H / 2;
  const G = red ? RED : GREEN, R = RED, B = red ? RED : BLUE;
  const L = 92;
  const S = (x, y, c = G, h = L) => stick(ctx, x, y, h, c);
  switch (n) {
    case 1: drawBird(ctx, cx, cy, red); break;
    case 2: S(cx, cy - 60); S(cx, cy + 60, B); break;
    case 3: S(cx, cy - 60); S(cx - 46, cy + 60, B); S(cx + 46, cy + 60, B); break;
    case 4: S(cx - 46, cy - 60); S(cx + 46, cy - 60, B); S(cx - 46, cy + 60, B); S(cx + 46, cy + 60); break;
    case 5: S(cx - 62, cy - 60); S(cx + 62, cy - 60, B); S(cx, cy, R); S(cx - 62, cy + 60, B); S(cx + 62, cy + 60); break;
    case 6: for (let i = 0; i < 3; i++) { S(cx + (i - 1) * 56, cy - 60); S(cx + (i - 1) * 56, cy + 60, B); } break;
    case 7: S(cx, cy - 104, R, 72); for (let i = 0; i < 3; i++) { S(cx + (i - 1) * 56, cy - 4, G, 72); S(cx + (i - 1) * 56, cy + 96, B, 72); } break;
    case 8: {
      // M字形
      const pos = [[-78, -1], [-26, 1], [26, 1], [78, -1]];
      for (const [dx, tilt] of pos) {
        ctx.save(); ctx.translate(cx + dx, cy - 64); ctx.rotate(tilt * 0.32); stick(ctx, 0, 0, 86, G); ctx.restore();
        ctx.save(); ctx.translate(cx + dx, cy + 64); ctx.rotate(-tilt * 0.32); stick(ctx, 0, 0, 86, B); ctx.restore();
      }
      break;
    }
    case 9: for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S(cx + (j - 1) * 62, cy + (i - 1) * 104, j === 1 ? R : (i === 1 ? B : G), 80); break;
    default: break;
  }
}

// 一索：オリジナルの小鳥
function drawBird(ctx, cx, cy, red) {
  const G = red ? RED : GREEN;
  ctx.save();
  ctx.translate(cx, cy + 10);
  // 尾羽
  for (let i = -2; i <= 2; i++) {
    ctx.save();
    ctx.rotate(i * 0.28);
    ctx.fillStyle = i % 2 ? BLUE : G;
    ctx.beginPath(); ctx.ellipse(0, 70, 16, 62, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = RED;
    ctx.beginPath(); ctx.arc(0, 112, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // 胴体
  ctx.fillStyle = G;
  ctx.beginPath(); ctx.ellipse(0, -6, 52, 64, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = FACE_BG;
  ctx.beginPath(); ctx.ellipse(8, 6, 30, 42, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.ellipse(8, 8, 20, 30, 0.2, 0, Math.PI * 2); ctx.fill();
  // 頭
  ctx.fillStyle = G;
  ctx.beginPath(); ctx.arc(-18, -84, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.moveTo(-46, -86); ctx.lineTo(-76, -76); ctx.lineTo(-46, -72); ctx.fill();
  ctx.fillStyle = FACE_BG;
  ctx.beginPath(); ctx.arc(-24, -90, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = THEME.eye;
  ctx.beginPath(); ctx.arc(-25, -90, 4, 0, Math.PI * 2); ctx.fill();
  // 冠羽
  ctx.strokeStyle = BLUE; ctx.lineWidth = 5;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-10, -110); ctx.lineTo(-4 + i * 12, -140 + i * 4); ctx.stroke(); }
  ctx.restore();
}

function drawMan(ctx, n, red) {
  const cx = FACE_W / 2;
  const num = red ? '伍' : KANJI_NUM[n - 1];
  text(ctx, num, cx, 100, 128, red ? RED : INK);
  text(ctx, '萬', cx, 240, 148, RED);
}

function drawHonor(ctx, k) {
  const cx = FACE_W / 2, cy = FACE_H / 2;
  if (k === 31) {
    // 白：枠だけ
    ctx.strokeStyle = THEME.haku;
    ctx.lineWidth = 9;
    roundRect(ctx, 46, 62, FACE_W - 92, FACE_H - 124, 12);
    ctx.stroke();
    ctx.lineWidth = 3;
    roundRect(ctx, 60, 76, FACE_W - 120, FACE_H - 152, 8);
    ctx.stroke();
    return;
  }
  const chars = ['東', '南', '西', '北', '', '發', '中'];
  const color = k === 32 ? GREEN : k === 33 ? RED : INK;
  text(ctx, chars[k - 27], cx, cy + 6, 196, color);
}

export function drawTileFace(canvas, kind, red, theme = 'white') {
  useTheme(theme);
  canvas.width = FACE_W;
  canvas.height = FACE_H;
  const ctx = canvas.getContext('2d');
  faceBase(ctx);
  if (kind < 9) drawMan(ctx, kind + 1, red);
  else if (kind < 18) drawPin(ctx, kind - 8, red);
  else if (kind < 27) drawSou(ctx, kind - 17, red);
  else drawHonor(ctx, kind);
  if (red) {
    // 赤ドラの印（小さな金の点）
    ctx.fillStyle = '#d9a42b';
    ctx.beginPath(); ctx.arc(FACE_W - 26, 26, 9, 0, Math.PI * 2); ctx.fill();
  }
  return canvas;
}

// 各牌の画像（UI表示用の dataURL も作る）
// map を渡すと、その中のキャンバスに描き直す（デザインの切り替え用）
export function buildFaceCanvases(theme = 'white', map = new Map()) {
  const canvasFor = (key) => map.get(key) || document.createElement('canvas');
  for (let k = 0; k < 34; k++) map.set(`${k}`, drawTileFace(canvasFor(`${k}`), k, false, theme));
  for (const k of [4, 13, 22]) map.set(`${k}r`, drawTileFace(canvasFor(`${k}r`), k, true, theme));
  useTheme('white');
  return map;
}

// ---- 卓 ----
function noise(ctx, w, h, amount, alpha) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
    d[i + 3] = 255 * alpha + (255 - 255 * alpha);
  }
  ctx.putImageData(img, 0, 0);
}

export function feltCanvas(size = 1024, worldHalf = 12.6) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.75);
  g.addColorStop(0, '#2b6a5a');
  g.addColorStop(1, '#17423a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  noise(ctx, size, size, 14, 1);
  // 繊維
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 6000; i++) {
    ctx.strokeStyle = Math.random() < 0.5 ? '#000' : '#9fd8c0';
    const x = Math.random() * size, y = Math.random() * size, a = Math.random() * Math.PI;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // 河の区画線（お手本の卓にある細い線）
  const u = size / (worldHalf * 2);
  const toPx = (v) => size / 2 + v * u;
  ctx.strokeStyle = 'rgba(190, 235, 215, 0.16)';
  ctx.lineWidth = 2.5;
  const r = 7.9;
  ctx.strokeRect(toPx(-r), toPx(-r), r * 2 * u, r * 2 * u);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(190, 235, 215, 0.10)';
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.beginPath(); ctx.moveTo(toPx(x * 3.2), toPx(y * 3.2)); ctx.lineTo(toPx(x * r), toPx(y * r)); ctx.stroke();
  }
  const r2 = 8.35;
  ctx.strokeRect(toPx(-r2), toPx(-r2), r2 * 2 * u, r2 * 2 * u);
  return c;
}

export function woodCanvas(w = 1024, h = 128) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3b2416';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const y0 = Math.random() * h;
    ctx.strokeStyle = Math.random() < 0.5 ? 'rgba(20,10,4,0.35)' : 'rgba(110,70,40,0.25)';
    ctx.lineWidth = 0.6 + Math.random() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = y0 + Math.sin(x * 0.006 + i) * 5 + Math.sin(x * 0.021 + i * 3) * 1.6;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  noise(ctx, w, h, 10, 1);
  return c;
}
