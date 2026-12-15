// 手牌の解析：向聴数・和了形の分解・待ち
import { NUM_KINDS, isYaochu } from './tiles.js';

// ---- 向聴数 ----
// counts: 34要素の枚数配列（副露を除いた手牌）。meldCount: 副露（暗槓含む）の数
export function shantenRegular(counts, meldCount = 0) {
  const c = counts.slice();
  let best = 8;
  const scan = (i, m, t, p) => {
    while (i < NUM_KINDS && c[i] === 0) i++;
    if (i >= NUM_KINDS) {
      const mm = m + meldCount;
      let tt = t;
      if (mm + tt > 4) tt = 4 - mm;
      const s = 8 - 2 * mm - tt - p;
      if (s < best) best = s;
      return;
    }
    if (!p && c[i] >= 2) {
      c[i] -= 2; scan(i, m, t, 1); c[i] += 2;
    }
    if (c[i] >= 3) {
      c[i] -= 3; scan(i, m + 1, t, p); c[i] += 3;
    }
    const suited = i < 27;
    const pos = i % 9;
    if (suited && pos <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; scan(i, m + 1, t, p); c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (c[i] >= 2) {
      c[i] -= 2; scan(i, m, t + 1, p); c[i] += 2;
    }
    if (suited && pos <= 7 && c[i + 1]) {
      c[i]--; c[i + 1]--; scan(i, m, t + 1, p); c[i]++; c[i + 1]++;
    }
    if (suited && pos <= 6 && c[i + 2]) {
      c[i]--; c[i + 2]--; scan(i, m, t + 1, p); c[i]++; c[i + 2]++;
    }
    const save = c[i];
    c[i] = 0; scan(i + 1, m, t, p); c[i] = save;
  };
  scan(0, 0, 0, 0);
  return best;
}

export function shantenChiitoi(counts) {
  let pairs = 0, kinds = 0;
  for (let i = 0; i < NUM_KINDS; i++) {
    if (counts[i] >= 1) kinds++;
    if (counts[i] >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

export function shantenKokushi(counts) {
  let kinds = 0, pair = 0;
  for (let i = 0; i < NUM_KINDS; i++) {
    if (!isYaochu(i)) continue;
    if (counts[i] >= 1) kinds++;
    if (counts[i] >= 2) pair = 1;
  }
  return 13 - kinds - pair;
}

export function shanten(counts, meldCount = 0) {
  let s = shantenRegular(counts, meldCount);
  if (meldCount === 0) {
    s = Math.min(s, shantenChiitoi(counts), shantenKokushi(counts));
  }
  return s;
}

// ---- 和了形の分解 ----
// 14枚(副露分を除く)の counts を、雀頭+面子に分解した全パターンを返す
// 戻り値: [{ pair: kind, groups: [{type:'seq'|'tri', kind}] }]
export function decompose(counts) {
  const results = [];
  const c = counts.slice();
  const groups = [];
  const rec = (i) => {
    while (i < NUM_KINDS && c[i] === 0) i++;
    if (i >= NUM_KINDS) {
      results.push(groups.slice());
      return;
    }
    if (c[i] >= 3) {
      c[i] -= 3; groups.push({ type: 'tri', kind: i }); rec(i); groups.pop(); c[i] += 3;
    }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      groups.push({ type: 'seq', kind: i }); rec(i); groups.pop();
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
  };
  const out = [];
  for (let p = 0; p < NUM_KINDS; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    results.length = 0;
    rec(0);
    for (const g of results) out.push({ pair: p, groups: g });
    c[p] += 2;
  }
  return out;
}

export function isChiitoi(counts) {
  let pairs = 0;
  for (let i = 0; i < NUM_KINDS; i++) {
    if (counts[i] === 2) pairs++;
    else if (counts[i] !== 0) return false;
  }
  return pairs === 7;
}

export function isKokushi(counts) {
  return shantenKokushi(counts) === -1;
}

// 和了形かどうか（役の有無は問わない）
export function isAgariShape(counts, meldCount) {
  return shanten(counts, meldCount) === -1;
}

// 13枚(副露分除く)に対する待ち牌の種類（4枚使い切りの牌は除く）
export function waits(counts, meldCount) {
  const res = [];
  for (let k = 0; k < NUM_KINDS; k++) {
    if (counts[k] >= 4) continue;
    counts[k]++;
    if (isAgariShape(counts, meldCount)) res.push(k);
    counts[k]--;
  }
  return res;
}

// 受け入れ枚数：向聴数を下げる牌の種類と残り枚数
export function ukeire(counts, meldCount, remaining) {
  const base = shanten(counts, meldCount);
  let total = 0;
  const kinds = [];
  for (let k = 0; k < NUM_KINDS; k++) {
    if (counts[k] >= 4 || remaining[k] <= 0) continue;
    counts[k]++;
    const s = shanten(counts, meldCount);
    counts[k]--;
    if (s < base) {
      total += remaining[k];
      kinds.push(k);
    }
  }
  return { total, kinds, shanten: base };
}
