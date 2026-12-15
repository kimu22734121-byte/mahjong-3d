// CPU の思考（5段階）
// 0:入門 1:初級 2:中級 3:上級 4:達人
import {
  toCounts, isHonor, isYaochu, isDragon, isTerminal, NUM_KINDS, doraOf, suitOf, HAKU, HATSU, CHUN,
} from './tiles.js';
import { shanten, ukeire, waits } from './hand.js';

export const LEVEL_NAMES = ['入門', '初級', '中級', '上級', '達人'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CpuController {
  constructor(level, { delay = 0, rng = Math.random } = {}) {
    this.level = level;
    this.delay = delay;
    this.rng = rng;
    this.isHuman = false;
  }

  async think(ms) {
    if (this.delay) await sleep(ms * this.delay);
  }

  // ---------- 自分の手番 ----------
  async chooseTurnAction(game, seat, opts) {
    await this.think(350 + this.rng() * 350);
    const p = game.players[seat];
    if (opts.tsumo) return { type: 'tsumo' };
    if (opts.inRiichi) {
      if (opts.ankan.length && this.level >= 2) return { type: 'ankan', kind: opts.ankan[0] };
      return { type: 'discard', tileId: p.drawn.id };
    }
    // 暗槓・加槓
    if (this.level >= 2) {
      for (const k of opts.ankan) {
        if (this.kanIsHarmless(p, k)) return { type: 'ankan', kind: k };
      }
      for (const k of opts.kakan) {
        if (!this.someoneRiichi(game, seat)) return { type: 'kakan', kind: k };
      }
    }
    const choice = this.chooseDiscard(game, seat, opts);
    // 立直判断
    if (opts.riichi.includes(choice.tileId)) {
      if (this.shouldRiichi(game, seat, choice)) return { type: 'discard', tileId: choice.tileId, riichi: true };
    } else if (opts.riichi.length && this.level >= 1) {
      // 聴牌が取れるのに崩す選択になった場合（ベタオリ以外）は聴牌を優先
      if (!choice.folding) {
        const best = this.bestTenpaiDiscard(game, seat, opts.riichi);
        if (this.shouldRiichi(game, seat, { tileId: best })) return { type: 'discard', tileId: best, riichi: true };
        return { type: 'discard', tileId: best };
      }
    }
    return { type: 'discard', tileId: choice.tileId };
  }

  kanIsHarmless(p, kind) {
    const c = toCounts(p.hand.map((t) => t.kind));
    const s0 = shanten(c, p.melds.length);
    const c2 = c.slice(); c2[kind] = 0;
    // 4枚を抜いた13枚相当（ツモ牌を含めて14枚→10枚＋次のツモ）
    const s1 = shanten(c2, p.melds.length + 1);
    return s1 <= s0;
  }

  someoneRiichi(game, seat) {
    return game.players.some((q) => q.seat !== seat && q.riichi);
  }

  shouldRiichi(game, seat, choice) {
    const p = game.players[seat];
    if (this.level === 0) return true;
    const c = toCounts(p.hand.filter((t) => t.id !== choice.tileId).map((t) => t.kind));
    const w = waits(c, p.melds.length);
    if (!w.length) return false;
    const vis = game.visibleCounts(seat);
    const left = w.reduce((a, k) => a + Math.max(0, 4 - vis[k]), 0);
    if (this.level >= 3 && left === 0) return false; // 空聴はリーチしない
    if (this.level >= 4) {
      // 役があり、打点が十分なら黙聴も
      const hasYaku = this.hasEasyYaku(game, seat, c);
      const dora = this.doraCount(game, p.hand.filter((t) => t.id !== choice.tileId));
      if (hasYaku && dora >= 3 && left >= 4) return false;
      // 終盤の悪い待ちは控える
      if (left <= 2 && game.remaining < 12) return false;
    }
    return true;
  }

  hasEasyYaku(game, seat, counts) {
    const p = game.players[seat];
    for (const k of [HAKU, HATSU, CHUN, game.seatWind(seat), game.roundWindKind]) if (counts[k] >= 3) return true;
    for (const m of p.melds) if (m.type !== 'chi' && [HAKU, HATSU, CHUN, game.seatWind(seat), game.roundWindKind].includes(m.kind)) return true;
    let simple = true;
    for (let k = 0; k < NUM_KINDS; k++) if (counts[k] && isYaochu(k)) simple = false;
    for (const m of p.melds) for (const t of m.tiles) if (isYaochu(t.kind)) simple = false;
    return simple;
  }

  doraCount(game, tiles) {
    const dk = game.doraKinds;
    let n = 0;
    for (const t of tiles) {
      if (t.red) n++;
      for (const d of dk) if (d === t.kind) n++;
    }
    return n;
  }

  bestTenpaiDiscard(game, seat, candidates) {
    const p = game.players[seat];
    const vis = game.visibleCounts(seat);
    let best = candidates[0], bestScore = -1;
    for (const id of candidates) {
      const c = toCounts(p.hand.filter((t) => t.id !== id).map((t) => t.kind));
      const w = waits(c, p.melds.length);
      const left = w.reduce((a, k) => a + Math.max(0, 4 - vis[k]), 0);
      const tile = game.tiles[id];
      const score = left * 10 - (tile.red ? 15 : 0) - (game.doraKinds.includes(tile.kind) ? 8 : 0);
      if (score > bestScore) { bestScore = score; best = id; }
    }
    return best;
  }

  allowedTiles(p, opts) {
    let ts = p.hand;
    if (opts.forbidden && opts.forbidden.length) {
      const f = ts.filter((t) => !opts.forbidden.includes(t.kind));
      if (f.length) ts = f;
    }
    return ts;
  }

  chooseDiscard(game, seat, opts) {
    const p = game.players[seat];
    const tiles = this.allowedTiles(p, opts);
    if (this.level === 0) return { tileId: this.beginnerDiscard(p, tiles).id };

    const counts = toCounts(p.hand.map((t) => t.kind));
    const meldCount = p.melds.length;
    const vis = game.visibleCounts(seat);
    const remaining = vis.map((v) => 4 - v);
    const curShanten = shanten(counts, meldCount);

    // 守備判断
    if (this.level >= 3) {
      const threat = this.threatLevel(game, seat);
      if (threat > 0) {
        const push = this.pushDecision(game, seat, curShanten, threat);
        if (!push) {
          const t = this.safestTile(game, seat, tiles);
          return { tileId: t.id, folding: true };
        }
      }
    }

    const seen = {};
    const evals = [];
    for (const t of tiles) {
      const key = t.kind + (t.red ? 'r' : '');
      if (seen[key]) continue;
      seen[key] = true;
      counts[t.kind]--;
      const s = shanten(counts, meldCount);
      let uk = 0;
      if (this.level >= 2 && s <= curShanten) uk = ukeire(counts, meldCount, remaining).total;
      counts[t.kind]++;
      let value = -s * 1000 + uk * 10;
      // 牌の価値（数牌の中ほど・ドラは残す）
      value -= this.tileKeepValue(game, seat, t, counts);
      evals.push({ tile: t, value, s });
    }
    evals.sort((a, b) => b.value - a.value);
    const top = evals.filter((e) => e.value >= evals[0].value - (this.level === 1 ? 300 : 0) && e.s === evals[0].s);
    const pick = this.level === 1 ? top[Math.floor(this.rng() * top.length)] : evals[0];
    return { tileId: pick.tile.id };
  }

  // 大きいほど「残したい」
  tileKeepValue(game, seat, t, counts) {
    if (this.level < 2) return 0;
    let v = 0;
    const k = t.kind;
    if (t.red) v += 25;
    if (game.doraKinds.includes(k)) v += 20;
    if (isHonor(k)) {
      const yakuhai = isDragon(k) || k === game.seatWind(seat) || k === game.roundWindKind;
      if (yakuhai && counts[k] >= 1) v += 12;
      else v -= 4;
    } else if (isTerminal(k)) v -= 2;
    else v += 2;
    // 鳴いている場合、役につながらない牌は手放しやすく
    const p = game.players[seat];
    if (this.level >= 3 && p.melds.length) {
      const tanyaoPath = p.melds.every((m) => m.tiles.every((x) => !isYaochu(x.kind)));
      if (tanyaoPath && isYaochu(k)) v -= 30;
      const flush = this.flushSuit(p);
      if (flush != null && !isHonor(k) && suitOf(k) !== flush) v -= 30;
    }
    return v;
  }

  flushSuit(p) {
    const suits = new Set();
    for (const m of p.melds) for (const t of m.tiles) if (!isHonor(t.kind)) suits.add(suitOf(t.kind));
    if (suits.size !== 1) return null;
    const s = [...suits][0];
    const n = p.hand.filter((t) => isHonor(t.kind) || suitOf(t.kind) === s).length;
    return n >= p.hand.length - 3 ? s : null;
  }

  beginnerDiscard(p, tiles) {
    // 孤立した字牌 → 孤立した端牌 → つながりの少ない牌、を適当に切る
    const counts = toCounts(p.hand.map((t) => t.kind));
    const conn = (k) => {
      if (counts[k] >= 2) return 3;
      if (isHonor(k)) return 0;
      let n = 0;
      for (const d of [-2, -1, 1, 2]) {
        const j = k + d;
        if (j >= 0 && j < 27 && Math.floor(j / 9) === Math.floor(k / 9) && counts[j]) n += Math.abs(d) === 1 ? 2 : 1;
      }
      return n + (isTerminal(k) ? 0 : 0.5);
    };
    let best = [], bestV = Infinity;
    for (const t of tiles) {
      const v = conn(t.kind) + this.rng() * 1.5;
      if (v < bestV) { bestV = v; best = t; }
    }
    return best;
  }

  // ---------- 守備 ----------
  threatLevel(game, seat) {
    let t = 0;
    for (const q of game.players) {
      if (q.seat === seat) continue;
      if (q.riichi) t += 2;
      else if (this.level >= 4 && q.melds.length >= 3) t += 1;
    }
    return t;
  }

  pushDecision(game, seat, sh, threat) {
    const p = game.players[seat];
    if (sh <= 0) {
      if (this.level >= 4) return true;
      return true;
    }
    if (sh >= 2) return false;
    // 一向聴：達人は手の価値で判断
    if (this.level >= 4) {
      const dora = this.doraCount(game, p.hand);
      return dora >= 2 && threat <= 2 && game.remaining > 20;
    }
    return false;
  }

  safety(game, seat, kind) {
    let worst = 100;
    for (const q of game.players) {
      if (q.seat === seat || !q.riichi) continue;
      let s;
      if (q.discardKinds.has(kind) || q.safeKinds.has(kind)) s = 100;
      else if (isHonor(kind)) {
        const vis = game.visibleCounts(seat)[kind];
        s = vis >= 3 ? 95 : vis === 2 ? 70 : 45;
      } else {
        const n = kind % 9;
        const has = (k) => q.discardKinds.has(k);
        let suji = false;
        if (n <= 2) suji = has(kind + 3);
        else if (n >= 6) suji = has(kind - 3);
        else suji = has(kind - 3) && has(kind + 3);
        s = suji ? (isTerminal(kind) ? 75 : 55) : (isTerminal(kind) ? 30 : 10 + Math.abs(4 - n));
        // 壁：4枚見えている牌の外側
        const vis = game.visibleCounts(seat);
        if (n <= 6 && vis[kind + 1] >= 4 && n <= 1) s = Math.max(s, 60);
        if (n >= 2 && vis[kind - 1] >= 4 && n >= 7) s = Math.max(s, 60);
      }
      worst = Math.min(worst, s);
    }
    return worst;
  }

  safestTile(game, seat, tiles) {
    let best = tiles[0], bestV = -Infinity;
    for (const t of tiles) {
      const v = this.safety(game, seat, t.kind) - (t.red ? 1 : 0);
      if (v > bestV) { bestV = v; best = t; }
    }
    return best;
  }

  // ---------- 他家の打牌への反応 ----------
  async chooseReaction(game, seat, opts) {
    await this.think(150);
    if (opts.ron) return { type: 'ron' };
    if (this.level === 0) return { type: 'pass' };
    const p = game.players[seat];
    const k = opts.tile.kind;
    const yakuhai = isDragon(k) || k === game.seatWind(seat) || k === game.roundWindKind;
    if (this.level >= 3 && this.threatLevel(game, seat) >= 2) {
      // 立直がいるときは、聴牌できる鳴き以外はしない
      return this.callIfTenpai(game, seat, opts);
    }
    if (opts.pon.length && yakuhai) return { type: 'pon', tiles: opts.pon[0] };
    if (this.level >= 2 && opts.pon.length) {
      // 既に鳴いて役が確定している手は、向聴数が進むなら鳴く
      if (this.hasYakuAfterCall(game, seat, opts.tile, opts.pon[0])) {
        if (this.improves(p, opts.pon[0], opts.tile)) return { type: 'pon', tiles: opts.pon[0] };
      }
    }
    if (this.level >= 3 && opts.chi.length) {
      for (const v of opts.chi) {
        if (this.hasYakuAfterCall(game, seat, opts.tile, v) && this.improves(p, v, opts.tile)) return { type: 'chi', tiles: v };
      }
    }
    return { type: 'pass' };
  }

  callIfTenpai(game, seat, opts) {
    const p = game.players[seat];
    for (const [type, list] of [['pon', opts.pon], ['chi', opts.chi]]) {
      for (const v of list) {
        if (!this.hasYakuAfterCall(game, seat, opts.tile, v)) continue;
        const rest = p.hand.filter((t) => !v.includes(t.id));
        if (shanten(toCounts(rest.map((t) => t.kind)), p.melds.length + 1) <= 0) return { type, tiles: v };
      }
    }
    return { type: 'pass' };
  }

  improves(p, ids, tile) {
    const before = shanten(toCounts(p.hand.map((t) => t.kind)), p.melds.length);
    const rest = p.hand.filter((t) => !ids.includes(t.id));
    const after = shanten(toCounts(rest.map((t) => t.kind)), p.melds.length + 1);
    return after < before;
  }

  // 鳴いた後に役が残りそうか（役牌・断幺九・混一色/清一色）
  hasYakuAfterCall(game, seat, tile, ids) {
    const p = game.players[seat];
    const rest = p.hand.filter((t) => !ids.includes(t.id));
    const used = [tile, ...ids.map((id) => game.tiles[id])];
    const melds = [...p.melds.map((m) => m.tiles), used];
    const yk = [HAKU, HATSU, CHUN, game.seatWind(seat), game.roundWindKind];
    // 役牌の刻子（鳴き済み or 手牌に3枚）
    for (const m of melds) if (m.length >= 3 && m[0].kind === m[1].kind && yk.includes(m[0].kind)) return true;
    const rc = toCounts(rest.map((t) => t.kind));
    for (const k of yk) if (rc[k] >= 3) return true;
    if (this.level >= 3) {
      for (const k of yk) if (rc[k] >= 2) return true; // 役牌の対子があれば後付けも可
      // 断幺九
      const allTiles = [...rest, ...melds.flat()];
      const yaochuN = allTiles.filter((t) => isYaochu(t.kind)).length;
      if (melds.flat().every((t) => !isYaochu(t.kind)) && yaochuN <= 1) return true;
      // 染め手
      if (this.level >= 4) {
        const suits = new Set(allTiles.filter((t) => !isHonor(t.kind)).map((t) => suitOf(t.kind)));
        const off = allTiles.filter((t) => !isHonor(t.kind) && suitOf(t.kind) !== suitOf(tile.kind)).length;
        if (!isHonor(tile.kind) && (suits.size === 1 || off <= 2) && melds.flat().every((t) => isHonor(t.kind) || suitOf(t.kind) === suitOf(tile.kind))) return true;
      }
    }
    return false;
  }
}

export { doraOf };
