// ゲーム進行（表示から独立したロジック）
import {
  buildTileSet, shuffle, toCounts, sortTiles, doraOf, makeRng, EAST,
} from './tiles.js';
import { shanten, waits, isAgariShape } from './hand.js';
import { evaluateWin } from './score.js';

export const SEAT_NAMES = ['あなた', 'CPU1', 'CPU2', 'CPU3'];

const noop = async () => {};

export class Game {
  /**
   * settings: { aka:boolean, length:'tonpu'|'hanchan', levels:[n,n,n], seed? }
   * controllers: [4] { chooseTurnAction(game, seat, opts), chooseReaction(game, seat, opts) }
   * hooks: 表示用のコールバック（すべて省略可・async）
   */
  constructor(settings, controllers, hooks = {}) {
    this.settings = settings;
    this.controllers = controllers;
    this.hooks = new Proxy(hooks, { get: (t, k) => t[k] || noop });
    this.rng = makeRng(settings.seed);
    this.tiles = buildTileSet(settings.aka !== false);
    this.players = [0, 1, 2, 3].map((seat) => ({
      seat,
      name: SEAT_NAMES[seat],
      score: 25000,
      hand: [],
      melds: [],
      discards: [],
    }));
    this.roundWind = 0; // 0=東場 1=南場
    this.kyoku = 0; // 0-3（親 = kyoku 番目の席）
    this.honba = 0;
    this.sticks = 0;
    this.finished = false;
    this.history = [];
    // セーブデータからの再開（局の始めの状態）
    const r = settings.resume;
    if (r) {
      this.roundWind = r.roundWind;
      this.kyoku = r.kyoku;
      this.honba = r.honba;
      this.sticks = r.sticks;
      r.scores.forEach((v, i) => { this.players[i].score = v; });
    }
  }

  // 局の始めの状態（セーブ用）
  snapshot() {
    return {
      settings: { aka: this.settings.aka !== false, length: this.settings.length, levels: this.settings.levels.slice() },
      roundWind: this.roundWind,
      kyoku: this.kyoku,
      honba: this.honba,
      sticks: this.sticks,
      scores: this.players.map((p) => p.score),
    };
  }

  get dealer() { return this.kyoku; }
  seatWind(seat) { return EAST + ((seat - this.dealer + 4) % 4); }
  get roundWindKind() { return EAST + this.roundWind; }
  get remaining() { return this.wall ? this.wall.length : 0; }
  get doraIndicators() { return this.dead ? this.dead.slice(4, 4 + 2 * this.doraCount).filter((_, i) => i % 2 === 0) : []; }
  get uraIndicators() { return this.dead ? this.dead.slice(5, 5 + 2 * this.doraCount).filter((_, i) => i % 2 === 0) : []; }
  get doraKinds() { return this.doraIndicators.map((t) => doraOf(t.kind)); }
  isLastRound() {
    const lastWind = this.settings.length === 'tonpu' ? 0 : 1;
    return this.roundWind === lastWind && this.kyoku === 3;
  }

  // 卓上に見えている牌の枚数（seat から見て）
  visibleCounts(seat) {
    const c = new Array(34).fill(0);
    for (const p of this.players) {
      for (const d of p.discards) if (!d.taken) c[d.tile.kind]++;
      for (const m of p.melds) for (const t of m.tiles) c[t.kind]++;
    }
    for (const t of this.doraIndicators) c[t.kind]++;
    if (seat != null) for (const t of this.players[seat].hand) c[t.kind]++;
    return c;
  }

  async run() {
    await this.hooks.gameStart(this);
    while (!this.finished) {
      const res = await this.playRound();
      this.history.push(res);
      this.advance(res);
    }
    // 供託は終了時トップへ
    const ranking = this.ranking();
    if (this.sticks) {
      this.players[ranking[0]].score += this.sticks * 1000;
      this.sticks = 0;
    }
    await this.hooks.gameEnd(this, this.ranking());
  }

  ranking() {
    // 同点は起家に近い順
    return [0, 1, 2, 3].sort((a, b) => this.players[b].score - this.players[a].score || a - b);
  }

  advance(res) {
    const dealerKeeps = res.dealerKeeps;
    if (dealerKeeps) this.honba++;
    else {
      this.honba = res.type === 'ryukyoku' ? this.honba + 1 : 0;
      this.kyoku++;
      if (this.kyoku === 4) { this.kyoku = 0; this.roundWind++; }
    }
    if (this.players.some((p) => p.score < 0)) { this.finished = true; return; }
    const endWind = this.settings.length === 'tonpu' ? 1 : 2;
    if (this.roundWind >= endWind) { this.finished = true; return; }
    // オーラスで親がトップなら終了（和了止め・聴牌止め）
    if (dealerKeeps && res.wasLastRound) {
      const r = this.ranking();
      const top = this.players[r[0]].score;
      if (r[0] === this.dealer && this.players[r[1]].score < top) this.finished = true;
    }
  }

  // ---------------- 一局 ----------------
  setupRound() {
    const tiles = shuffle(this.tiles.slice(), this.rng);
    this.dead = tiles.slice(0, 14);
    this.wall = tiles.slice(14);
    // 画面で山を並べるための情報：配る前の山の順番と、山を割る位置を決めるサイコロ
    // （サイコロは牌の並びから決めるので、乱数の進み方は変わらない）
    this.liveOrder = this.wall.slice();
    this.dice = [tiles[0].id % 6 + 1, (tiles[1].id * 7 + tiles[2].id) % 6 + 1];
    this.doraCount = 1;
    this.pendingDora = 0;
    this.rinshanIdx = 0;
    this.kanCount = 0;
    this.anyCall = false;
    this.lastDiscard = null;
    for (const p of this.players) {
      p.hand = [];
      p.melds = [];
      p.discards = [];
      p.riichi = 0;
      p.riichiPending = false;
      p.ippatsu = false;
      p.furitenTemp = false;
      p.furitenRiichi = false;
      p.discardKinds = new Set();
      p.safeKinds = new Set(); // 立直後に通った牌（AI用）
      p.riichiTurnIndex = -1;
      p.drawn = null;
    }
    for (let i = 0; i < 13; i++) {
      for (let s = 0; s < 4; s++) this.players[(this.dealer + s) % 4].hand.push(this.wall.shift());
    }
    for (const p of this.players) sortTiles(p.hand);
  }

  async playRound() {
    this.setupRound();
    await this.hooks.roundStart(this);

    let turn = this.dealer;
    let mode = 'draw';
    for (;;) {
      const p = this.players[turn];
      let rinshan = false;
      if (mode === 'draw' || mode === 'rinshan') {
        let tile;
        if (mode === 'draw') {
          if (this.wall.length === 0) return this.exhaustiveDraw();
          tile = this.wall.shift();
        } else {
          tile = this.dead[this.rinshanIdx++];
          this.wall.pop();
          rinshan = true;
        }
        p.hand.push(tile);
        p.drawn = tile;
        await this.hooks.draw(this, turn, tile, { rinshan });
      } else {
        p.drawn = null;
      }

      const opts = this.turnOptions(turn, { rinshan, afterCall: mode === 'afterCall' });
      const action = await this.controllers[turn].chooseTurnAction(this, turn, opts);

      if (action.type === 'tsumo' && opts.tsumo) {
        return this.settleTsumo(turn, opts.tsumo);
      }
      if ((action.type === 'ankan' && opts.ankan.includes(action.kind))
        || (action.type === 'kakan' && opts.kakan.includes(action.kind))) {
        const won = await this.selfKan(turn, action.type, action.kind);
        if (won) return won;
        mode = 'rinshan';
        continue;
      }

      // 打牌
      let tileId = action.tileId;
      if (action.type !== 'discard' || !p.hand.some((t) => t.id === tileId)) {
        tileId = (p.drawn || p.hand[p.hand.length - 1]).id;
      }
      if (p.riichi && p.drawn) tileId = p.drawn.id; // 立直後はツモ切りのみ
      if (opts.forbidden.length && opts.forbidden.includes(this.tiles[tileId].kind)) {
        const alt = p.hand.find((t) => !opts.forbidden.includes(t.kind));
        if (alt) tileId = alt.id;
      }
      const riichi = !!action.riichi && opts.riichi.includes(tileId);
      const tile = await this.discard(turn, tileId, riichi);

      // 他家の反応
      const r = await this.reactions(turn, tile, { houtei: this.wall.length === 0 });
      if (r.ron) return r.ron;
      if (p.riichiPending) {
        p.riichiPending = false;
        p.score -= 1000;
        this.sticks++;
        await this.hooks.riichiDeposit(this, turn);
      }
      if (r.call) {
        turn = r.call.seat;
        mode = r.call.type === 'minkan' ? 'rinshan' : 'afterCall';
        continue;
      }
      if (this.wall.length === 0) return this.exhaustiveDraw();
      turn = (turn + 1) % 4;
      mode = 'draw';
    }
  }

  winCtx(seat, concealedTiles, winTile, extra) {
    const p = this.players[seat];
    const tiles = concealedTiles;
    let aka = tiles.filter((t) => t.red).length;
    for (const m of p.melds) aka += m.tiles.filter((t) => t.red).length;
    return {
      concealed: toCounts(tiles.map((t) => t.kind)),
      melds: p.melds.map((m) => ({ type: m.type, kind: m.kind })),
      winKind: winTile.kind,
      riichi: p.riichi,
      ippatsu: p.ippatsu,
      seatWind: this.seatWind(seat),
      roundWind: this.roundWindKind,
      doraKinds: this.doraKinds,
      uraKinds: this.uraIndicators.map((t) => doraOf(t.kind)),
      aka,
      dealer: seat === this.dealer,
      ...extra,
    };
  }

  turnOptions(seat, { rinshan, afterCall }) {
    const p = this.players[seat];
    const opts = { tsumo: null, riichi: [], ankan: [], kakan: [], forbidden: [], afterCall, inRiichi: !!p.riichi };
    const counts = toCounts(p.hand.map((t) => t.kind));
    const meldCount = p.melds.length;
    if (!afterCall && p.drawn) {
      if (isAgariShape(counts, meldCount)) {
        const first = !this.anyCall && p.discards.length === 0;
        opts.tsumo = evaluateWin(this.winCtx(seat, p.hand, p.drawn, {
          tsumo: true,
          rinshan,
          haitei: this.wall.length === 0 && !rinshan,
          tenhou: first && seat === this.dealer,
          chiihou: first && seat !== this.dealer,
        }));
      }
      const canKan = this.kanCount < 4 && this.wall.length > 0;
      if (canKan) {
        for (let k = 0; k < 34; k++) {
          if (counts[k] !== 4) continue;
          if (p.riichi) {
            // 立直中はツモ牌での暗槓かつ待ちが変わらない場合のみ
            if (p.drawn.kind !== k) continue;
            const before = counts.slice(); before[k]--;
            const after = counts.slice(); after[k] = 0;
            const w1 = waits(before, meldCount).join();
            const w2 = waits(after, meldCount + 1).join();
            if (w1 !== w2 || !w1) continue;
          }
          opts.ankan.push(k);
        }
        if (!p.riichi) {
          for (const m of p.melds) if (m.type === 'pon' && counts[m.kind] > 0) opts.kakan.push(m.kind);
        }
      }
    }
    const closed = p.melds.every((m) => m.type === 'ankan');
    if (!p.riichi && closed && p.score >= 1000 && this.wall.length >= 4 && !afterCall) {
      const ok = {};
      for (const t of p.hand) {
        if (!(t.kind in ok)) {
          counts[t.kind]--;
          ok[t.kind] = shanten(counts, meldCount) === 0;
          counts[t.kind]++;
        }
        if (ok[t.kind]) opts.riichi.push(t.id);
      }
    }
    if (afterCall && this.lastCall && this.lastCall.seat === seat) opts.forbidden = this.lastCall.forbidden;
    return opts;
  }

  async discard(seat, tileId, riichi) {
    const p = this.players[seat];
    const idx = p.hand.findIndex((t) => t.id === tileId);
    const [tile] = p.hand.splice(idx, 1);
    const tsumogiri = p.drawn && p.drawn.id === tile.id;
    p.drawn = null;
    sortTiles(p.hand);
    if (p.ippatsu && !riichi) p.ippatsu = false;
    if (riichi) {
      p.riichi = (!this.anyCall && p.discards.length === 0) ? 2 : 1;
      p.ippatsu = true;
      p.riichiPending = true;
      p.riichiTurnIndex = p.discards.length;
    }
    p.discards.push({ tile, riichi, taken: false, tsumogiri });
    p.discardKinds.add(tile.kind);
    if (!p.riichi) p.furitenTemp = false;
    for (const q of this.players) if (q.riichi && q.seat !== seat) q.safeKinds.add(tile.kind);
    this.lastDiscard = { seat, tile };
    this.lastCall = null;
    if (riichi) await this.hooks.announce(this, seat, 'riichi');
    await this.hooks.discard(this, seat, tile, { riichi, tsumogiri });
    if (this.pendingDora) {
      this.doraCount += this.pendingDora;
      this.pendingDora = 0;
      await this.hooks.doraReveal(this);
    }
    return tile;
  }

  isFuriten(seat) {
    const p = this.players[seat];
    if (p.furitenTemp || p.furitenRiichi) return true;
    const w = waits(toCounts(p.hand.map((t) => t.kind)), p.melds.length);
    return w.some((k) => p.discardKinds.has(k));
  }

  // seat が tile でロンできるか（役ありの結果を返す）
  ronCheck(seat, tile, extra = {}) {
    const p = this.players[seat];
    const tiles = [...p.hand, tile];
    const counts = toCounts(tiles.map((t) => t.kind));
    if (!isAgariShape(counts, p.melds.length)) return { shape: false, result: null };
    if (this.isFuriten(seat)) return { shape: true, result: null };
    const result = evaluateWin(this.winCtx(seat, tiles, tile, {
      tsumo: false,
      chiihou: false,
      tenhou: false,
      ...extra,
    }));
    return { shape: true, result };
  }

  reactionOptions(seat, from, tile, { houtei, chankan }) {
    const p = this.players[seat];
    const opts = { tile, from, ron: null, pon: [], chi: [], minkan: null };
    const rc = this.ronCheck(seat, tile, { houtei, chankan });
    opts.ron = rc.result;
    opts.ronShape = rc.shape;
    if (chankan || p.riichi || this.wall.length === 0) return opts;
    const same = p.hand.filter((t) => t.kind === tile.kind);
    if (same.length >= 2) {
      const plain = same.filter((t) => !t.red);
      const red = same.filter((t) => t.red);
      if (plain.length >= 2) opts.pon.push([plain[0].id, plain[1].id]);
      if (red.length && plain.length >= 1) opts.pon.push([red[0].id, plain[0].id]);
    }
    if (same.length === 3 && this.kanCount < 4) opts.minkan = same.map((t) => t.id);
    if (seat === (from + 1) % 4 && tile.kind < 27) {
      const k = tile.kind, n = k % 9;
      const pick = (kind) => {
        const ts = p.hand.filter((t) => t.kind === kind);
        return ts;
      };
      const pats = [];
      if (n >= 2) pats.push([k - 2, k - 1]);
      if (n >= 1 && n <= 7) pats.push([k - 1, k + 1]);
      if (n <= 6) pats.push([k + 1, k + 2]);
      for (const [a, b] of pats) {
        const ta = pick(a), tb = pick(b);
        if (!ta.length || !tb.length) continue;
        const variants = [];
        for (const x of uniqRed(ta)) for (const y of uniqRed(tb)) variants.push([x.id, y.id]);
        for (const v of variants) {
          // 喰い替えで切る牌がなくなる場合は不可
          const rest = p.hand.filter((t) => !v.includes(t.id));
          const forb = chiForbidden(k, a, b);
          if (rest.every((t) => forb.includes(t.kind))) continue;
          opts.chi.push(v);
        }
      }
    }
    return opts;
  }

  async reactions(from, tile, { houtei = false, chankan = false } = {}) {
    const order = [1, 2, 3].map((i) => (from + i) % 4);
    const optsBySeat = {};
    const decisions = {};
    for (const s of order) {
      const o = this.reactionOptions(s, from, tile, { houtei, chankan });
      if (!o.ron && !o.pon.length && !o.chi.length && !o.minkan) {
        if (o.ronShape) this.markFuriten(s);
        continue;
      }
      optsBySeat[s] = o;
    }
    // 人間を最後に聞く（CPUの判断が先に見えないように内部で決めておく）
    const seats = Object.keys(optsBySeat).map(Number).sort((a, b) => (this.controllers[a].isHuman ? 1 : 0) - (this.controllers[b].isHuman ? 1 : 0));
    for (const s of seats) {
      decisions[s] = await this.controllers[s].chooseReaction(this, s, optsBySeat[s]);
    }
    const rons = order.filter((s) => decisions[s] && decisions[s].type === 'ron' && optsBySeat[s].ron);
    for (const s of order) {
      if (optsBySeat[s] && optsBySeat[s].ronShape && !rons.includes(s)) this.markFuriten(s);
    }
    if (rons.length) {
      return { ron: await this.settleRon(from, rons.map((s) => ({ seat: s, result: optsBySeat[s].ron })), tile) };
    }
    if (chankan) return {};
    // ポン・カン優先、次にチー
    for (const s of order) {
      const d = decisions[s];
      if (!d) continue;
      if (d.type === 'pon' && optsBySeat[s].pon.length) {
        const ids = optsBySeat[s].pon.find((v) => v.join() === (d.tiles || []).join()) || optsBySeat[s].pon[0];
        return { call: await this.openCall(s, from, tile, 'pon', ids) };
      }
      if (d.type === 'minkan' && optsBySeat[s].minkan) {
        return { call: await this.openCall(s, from, tile, 'minkan', optsBySeat[s].minkan) };
      }
    }
    for (const s of order) {
      const d = decisions[s];
      if (d && d.type === 'chi' && optsBySeat[s].chi.length) {
        const ids = optsBySeat[s].chi.find((v) => v.join() === (d.tiles || []).join()) || optsBySeat[s].chi[0];
        return { call: await this.openCall(s, from, tile, 'chi', ids) };
      }
    }
    return {};
  }

  markFuriten(seat) {
    const p = this.players[seat];
    if (p.riichi) p.furitenRiichi = true; else p.furitenTemp = true;
  }

  async openCall(seat, from, tile, type, ids) {
    const p = this.players[seat];
    const fromP = this.players[from];
    fromP.discards[fromP.discards.length - 1].taken = true;
    const own = ids.map((id) => p.hand.find((t) => t.id === id));
    p.hand = p.hand.filter((t) => !ids.includes(t.id));
    const all = [...own, tile];
    const kinds = all.map((t) => t.kind).sort((a, b) => a - b);
    const meld = {
      type, kind: kinds[0], tiles: all, called: tile, from: (from - seat + 4) % 4,
    };
    p.melds.push(meld);
    this.anyCall = true;
    for (const q of this.players) q.ippatsu = false;
    let forbidden = [];
    if (type === 'pon') forbidden = [tile.kind];
    if (type === 'chi') forbidden = chiForbidden(tile.kind, own[0].kind, own[1].kind);
    this.lastCall = { seat, forbidden };
    if (type === 'minkan') {
      this.kanCount++;
      this.pendingDora++;
    }
    await this.hooks.announce(this, seat, type === 'minkan' ? 'kan' : type);
    await this.hooks.call(this, seat, meld);
    return { seat, type };
  }

  async selfKan(seat, type, kind) {
    const p = this.players[seat];
    this.anyCall = true;
    for (const q of this.players) q.ippatsu = false;
    this.kanCount++;
    if (type === 'ankan') {
      const tiles = p.hand.filter((t) => t.kind === kind);
      p.hand = p.hand.filter((t) => t.kind !== kind);
      p.melds.push({ type: 'ankan', kind, tiles, called: null, from: 0 });
      p.drawn = null;
      sortTiles(p.hand);
      await this.hooks.announce(this, seat, 'kan');
      await this.hooks.call(this, seat, p.melds[p.melds.length - 1]);
      this.doraCount++;
      await this.hooks.doraReveal(this);
      return null;
    }
    // 加槓
    const tile = p.hand.find((t) => t.kind === kind);
    p.hand = p.hand.filter((t) => t !== tile);
    p.drawn = null;
    sortTiles(p.hand);
    const meld = p.melds.find((m) => m.type === 'pon' && m.kind === kind);
    meld.type = 'kakan';
    meld.added = tile;
    meld.tiles.push(tile);
    await this.hooks.announce(this, seat, 'kan');
    await this.hooks.call(this, seat, meld);
    // 槍槓
    const r = await this.reactions(seat, tile, { chankan: true });
    if (r.ron) return r.ron;
    this.pendingDora++;
    return null;
  }

  // ---------------- 精算 ----------------
  handInfo(seat, winTile) {
    const p = this.players[seat];
    return {
      seat,
      hand: p.hand.filter((t) => !winTile || t.id !== winTile.id),
      melds: p.melds,
      winTile,
    };
  }

  async settleTsumo(seat, result) {
    const deltas = [0, 0, 0, 0];
    const dealerWin = seat === this.dealer;
    for (let s = 0; s < 4; s++) {
      if (s === seat) continue;
      let pay = dealerWin ? result.tsumoAll : (s === this.dealer ? result.tsumoDealer : result.tsumoChild);
      pay += this.honba * 100;
      deltas[s] -= pay;
      deltas[seat] += pay;
    }
    deltas[seat] += this.sticks * 1000;
    const before = this.players.map((p) => p.score);
    const sticks = this.sticks;
    this.sticks = 0;
    this.players.forEach((p, i) => { p.score += deltas[i]; });
    const info = {
      type: 'tsumo',
      winners: [{ ...this.handInfo(seat, this.players[seat].drawn), result }],
      from: null,
      deltas,
      before,
      after: this.players.map((p) => p.score),
      dora: this.doraIndicators,
      ura: this.uraIndicators,
      honba: this.honba,
      sticks,
      dealerKeeps: dealerWin,
      wasLastRound: this.isLastRound(),
    };
    await this.hooks.announce(this, seat, 'tsumo');
    await this.hooks.roundEnd(this, info);
    return info;
  }

  async settleRon(from, winners, tile) {
    const deltas = [0, 0, 0, 0];
    winners.forEach((w, i) => {
      let pay = w.result.ron;
      if (i === 0) pay += this.honba * 300;
      deltas[from] -= pay;
      deltas[w.seat] += pay;
    });
    // 立直宣言牌でのロン：供託は出さない
    const fromP = this.players[from];
    if (fromP.riichiPending) { fromP.riichiPending = false; fromP.riichi = 0; }
    deltas[winners[0].seat] += this.sticks * 1000;
    const sticks = this.sticks;
    this.sticks = 0;
    const before = this.players.map((p) => p.score);
    this.players.forEach((p, i) => { p.score += deltas[i]; });
    const info = {
      type: 'ron',
      winners: winners.map((w) => ({ ...this.handInfo(w.seat, null), winTile: tile, result: w.result })),
      from,
      deltas,
      before,
      after: this.players.map((p) => p.score),
      dora: this.doraIndicators,
      ura: this.uraIndicators,
      honba: this.honba,
      sticks,
      dealerKeeps: winners.some((w) => w.seat === this.dealer),
      wasLastRound: this.isLastRound(),
    };
    for (const w of winners) await this.hooks.announce(this, w.seat, 'ron', { multi: winners.length > 1 });
    await this.hooks.roundEnd(this, info);
    return info;
  }

  async exhaustiveDraw() {
    const tenpai = this.players.map((p) => {
      const c = toCounts(p.hand.map((t) => t.kind));
      return waits(c, p.melds.length).length > 0;
    });
    const n = tenpai.filter(Boolean).length;
    const deltas = [0, 0, 0, 0];
    if (n > 0 && n < 4) {
      for (let s = 0; s < 4; s++) deltas[s] = tenpai[s] ? 3000 / n : -3000 / (4 - n);
    }
    const before = this.players.map((p) => p.score);
    this.players.forEach((p, i) => { p.score += deltas[i]; });
    const info = {
      type: 'ryukyoku',
      tenpai,
      deltas,
      before,
      after: this.players.map((p) => p.score),
      dealerKeeps: tenpai[this.dealer],
      wasLastRound: this.isLastRound(),
    };
    await this.hooks.announce(this, null, 'ryukyoku');
    await this.hooks.roundEnd(this, info);
    return info;
  }
}

function uniqRed(ts) {
  const plain = ts.find((t) => !t.red);
  const red = ts.find((t) => t.red);
  return [plain, red].filter(Boolean);
}

// チーした後に切れない牌（喰い替え）
export function chiForbidden(called, a, b) {
  const forb = [called];
  const lo = Math.min(a, b), hi = Math.max(a, b);
  if (hi - lo === 1) {
    // 両面で鳴いた場合、反対側の筋も禁止
    if (called === lo - 1 && hi + 1 < Math.floor(lo / 9) * 9 + 9) forb.push(hi + 1);
    if (called === hi + 1 && lo - 1 >= Math.floor(lo / 9) * 9) forb.push(lo - 1);
  }
  return forb;
}
