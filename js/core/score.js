// 役判定と点数計算
import {
  NUM_KINDS, HAKU, HATSU, CHUN, WIND_NAMES,
  isHonor, isYaochu, isTerminal, isWind, isDragon, suitOf,
} from './tiles.js';
import { decompose, isChiitoi, isKokushi } from './hand.js';

const ceil100 = (x) => Math.ceil(x / 100) * 100;

export function calcPoints(han, fu, yakuman, dealer) {
  let base, label = '';
  if (yakuman > 0) {
    base = 8000 * yakuman;
    label = yakuman > 1 ? `${yakuman}倍役満` : '役満';
  } else if (han >= 13) { base = 8000; label = '数え役満'; }
  else if (han >= 11) { base = 6000; label = '三倍満'; }
  else if (han >= 8) { base = 4000; label = '倍満'; }
  else if (han >= 6) { base = 3000; label = '跳満'; }
  else {
    base = fu * 2 ** (han + 2);
    if (han >= 5 || base >= 2000) { base = 2000; label = '満貫'; }
  }
  return {
    base,
    label,
    ron: ceil100(base * (dealer ? 6 : 4)),
    // 親のツモ：子それぞれが払う額
    tsumoAll: ceil100(base * 2),
    // 子のツモ：親が払う額 / 子が払う額
    tsumoDealer: ceil100(base * 2),
    tsumoChild: ceil100(base),
  };
}

// 全体の牌の枚数（ドラ計算用）
function totalCounts(ctx) {
  const c = ctx.concealed.slice();
  for (const m of ctx.melds) {
    if (m.type === 'chi') { c[m.kind]++; c[m.kind + 1]++; c[m.kind + 2]++; }
    else if (m.type === 'pon') c[m.kind] += 3;
    else c[m.kind] += 4;
  }
  return c;
}

function countDora(ctx, total) {
  let dora = 0, ura = 0;
  for (const k of ctx.doraKinds) dora += total[k];
  if (ctx.riichi) for (const k of ctx.uraKinds || []) ura += total[k];
  return { dora, ura, aka: ctx.aka || 0 };
}

// 状況役（手の形に依らないもの）
function situationalYaku(ctx, menzen) {
  const y = [];
  if (ctx.riichi === 2) y.push(['ダブル立直', 2]);
  else if (ctx.riichi) y.push(['立直', 1]);
  if (ctx.riichi && ctx.ippatsu) y.push(['一発', 1]);
  if (menzen && ctx.tsumo) y.push(['門前清自摸和', 1]);
  if (ctx.haitei && ctx.tsumo && !ctx.rinshan) y.push(['海底摸月', 1]);
  if (ctx.houtei && !ctx.tsumo) y.push(['河底撈魚', 1]);
  if (ctx.rinshan && ctx.tsumo) y.push(['嶺上開花', 1]);
  if (ctx.chankan) y.push(['槍槓', 1]);
  return y;
}

function colorYaku(total, menzen) {
  const suits = new Set();
  let honors = false;
  for (let k = 0; k < NUM_KINDS; k++) {
    if (!total[k]) continue;
    if (isHonor(k)) honors = true; else suits.add(suitOf(k));
  }
  if (suits.size === 1 && !honors) return ['清一色', menzen ? 6 : 5];
  if (suits.size === 1 && honors) return ['混一色', menzen ? 3 : 2];
  return null;
}

function yakumanCommon(ctx, total) {
  const y = [];
  if (ctx.tenhou) y.push(['天和', 1]);
  if (ctx.chiihou) y.push(['地和', 1]);
  let allHonor = true, allTerm = true, allGreen = true;
  const green = new Set([19, 20, 21, 23, 25, HATSU]);
  for (let k = 0; k < NUM_KINDS; k++) {
    if (!total[k]) continue;
    if (!isHonor(k)) allHonor = false;
    if (!isTerminal(k)) allTerm = false;
    if (!green.has(k)) allGreen = false;
  }
  if (allHonor) y.push(['字一色', 1]);
  if (allTerm) y.push(['清老頭', 1]);
  if (allGreen) y.push(['緑一色', 1]);
  return y;
}

function finish(ctx, yakuList, yakumanList, fu, total) {
  const dealer = ctx.dealer;
  if (yakumanList.length) {
    const n = yakumanList.reduce((a, [, v]) => a + v, 0);
    const pts = calcPoints(0, 0, n, dealer);
    return {
      yaku: yakumanList.map(([name, v]) => ({ name, han: v > 1 ? 'ダブル役満' : '役満', yakuman: v })),
      han: 0, fu: 0, yakuman: n, ...pts,
    };
  }
  if (!yakuList.length) return null;
  let han = yakuList.reduce((a, [, h]) => a + h, 0);
  const d = countDora(ctx, total);
  const list = yakuList.map(([name, h]) => ({ name, han: h }));
  if (d.dora) list.push({ name: 'ドラ', han: d.dora });
  if (d.aka) list.push({ name: '赤ドラ', han: d.aka });
  if (ctx.riichi) list.push({ name: '裏ドラ', han: d.ura });
  han += d.dora + d.aka + d.ura;
  const pts = calcPoints(han, fu, 0, dealer);
  return { yaku: list, han, fu, yakuman: 0, ...pts };
}

function better(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (b.ron !== a.ron) return b.ron > a.ron ? b : a;
  if (b.han !== a.han) return b.han > a.han ? b : a;
  return b.fu > a.fu ? b : a;
}

// 待ちの形
function waitType(set, win) {
  if (set === 'pair') return 'tanki';
  if (set.type !== 'seq') return 'shanpon';
  const pos = set.kind % 9;
  if (win === set.kind + 1) return 'kanchan';
  if (win === set.kind && pos === 6) return 'penchan';
  if (win === set.kind + 2 && pos === 0) return 'penchan';
  return 'ryanmen';
}

function evalRegular(ctx, decomp, winTarget, total, menzen) {
  const sets = [];
  decomp.groups.forEach((g, i) => {
    const open = (i === winTarget && g.type === 'tri' && !ctx.tsumo);
    sets.push({ type: g.type, kind: g.kind, open, concealed: !open });
  });
  for (const m of ctx.melds) {
    if (m.type === 'chi') sets.push({ type: 'seq', kind: m.kind, open: true, concealed: false });
    else if (m.type === 'pon') sets.push({ type: 'tri', kind: m.kind, open: true, concealed: false });
    else sets.push({ type: 'kan', kind: m.kind, open: m.type !== 'ankan', concealed: m.type === 'ankan' });
  }
  const pair = decomp.pair;
  const win = ctx.winKind;
  const wt = waitType(winTarget === -1 ? 'pair' : decomp.groups[winTarget], win);

  const trips = sets.filter((s) => s.type !== 'seq');
  const seqs = sets.filter((s) => s.type === 'seq');
  const conTrips = trips.filter((s) => s.concealed).length;
  const kans = sets.filter((s) => s.type === 'kan').length;
  const yakuhaiKinds = new Set([HAKU, HATSU, CHUN, ctx.seatWind, ctx.roundWind]);

  // 役満
  const ym = yakumanCommon(ctx, total);
  const dragonTrips = trips.filter((s) => isDragon(s.kind)).length;
  const windTrips = trips.filter((s) => isWind(s.kind)).length;
  if (dragonTrips === 3) ym.push(['大三元', 1]);
  if (conTrips === 4) ym.push(wt === 'tanki' ? ['四暗刻単騎', 2] : ['四暗刻', 1]);
  if (windTrips === 4) ym.push(['大四喜', 2]);
  else if (windTrips === 3 && isWind(pair)) ym.push(['小四喜', 1]);
  if (kans === 4) ym.push(['四槓子', 1]);
  if (ctx.melds.length === 0) {
    const s = suitOf(win);
    if (s < 3) {
      const c = ctx.concealed;
      let one = true;
      for (let k = 0; k < NUM_KINDS; k++) if (c[k] && suitOf(k) !== s) one = false;
      if (one) {
        const b = s * 9;
        const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
        let ok = true;
        for (let i = 0; i < 9; i++) if (c[b + i] < need[i]) ok = false;
        if (ok) {
          const before = c.slice(b, b + 9);
          before[win - b]--;
          const junsei = before.every((v, i) => v === need[i]);
          ym.push(junsei ? ['純正九蓮宝燈', 2] : ['九蓮宝燈', 1]);
        }
      }
    }
  }
  if (ym.length) return finish(ctx, [], ym, 0, total);

  // 通常役
  const y = situationalYaku(ctx, menzen);
  const pairYakuhai = yakuhaiKinds.has(pair);
  const pinfu = menzen && seqs.length === 4 && !pairYakuhai && wt === 'ryanmen';
  if (pinfu) y.push(['平和', 1]);
  let allSimple = true;
  for (let k = 0; k < NUM_KINDS; k++) if (total[k] && isYaochu(k)) allSimple = false;
  if (allSimple) y.push(['断幺九', 1]);
  for (const s of trips) {
    if (s.kind === HAKU) y.push(['役牌 白', 1]);
    if (s.kind === HATSU) y.push(['役牌 發', 1]);
    if (s.kind === CHUN) y.push(['役牌 中', 1]);
    if (s.kind === ctx.seatWind) y.push([`自風 ${WIND_NAMES[s.kind - 27]}`, 1]);
    if (s.kind === ctx.roundWind) y.push([`場風 ${WIND_NAMES[s.kind - 27]}`, 1]);
  }
  if (menzen) {
    const seqCount = {};
    for (const s of seqs) seqCount[s.kind] = (seqCount[s.kind] || 0) + 1;
    let peiko = 0;
    for (const v of Object.values(seqCount)) peiko += Math.floor(v / 2);
    if (peiko >= 2) y.push(['二盃口', 3]);
    else if (peiko === 1) y.push(['一盃口', 1]);
  }
  for (let n = 0; n < 7; n++) {
    if ([0, 1, 2].every((s) => seqs.some((q) => q.kind === s * 9 + n))) {
      y.push(['三色同順', menzen ? 2 : 1]); break;
    }
  }
  for (let s = 0; s < 3; s++) {
    if ([0, 3, 6].every((n) => seqs.some((q) => q.kind === s * 9 + n))) {
      y.push(['一気通貫', menzen ? 2 : 1]); break;
    }
  }
  const setHasYaochu = (s) => (s.type === 'seq' ? (s.kind % 9 === 0 || s.kind % 9 === 6) : isYaochu(s.kind));
  if (seqs.length && sets.every(setHasYaochu) && isYaochu(pair)) {
    const honors = sets.some((s) => s.type !== 'seq' && isHonor(s.kind)) || isHonor(pair);
    if (honors) y.push(['混全帯幺九', menzen ? 2 : 1]);
    else y.push(['純全帯幺九', menzen ? 3 : 2]);
  }
  if (trips.length === 4) y.push(['対々和', 2]);
  if (conTrips === 3) y.push(['三暗刻', 2]);
  for (let n = 0; n < 9; n++) {
    if ([0, 1, 2].every((s) => trips.some((q) => q.kind === s * 9 + n))) { y.push(['三色同刻', 2]); break; }
  }
  if (kans === 3) y.push(['三槓子', 2]);
  if (dragonTrips === 2 && isDragon(pair)) y.push(['小三元', 2]);
  if (!seqs.length && trips.every((s) => isYaochu(s.kind)) && isYaochu(pair)) y.push(['混老頭', 2]);
  const col = colorYaku(total, menzen);
  if (col) y.push(col);

  // 符
  let fu;
  if (pinfu && ctx.tsumo) fu = 20;
  else {
    fu = 20;
    if (menzen && !ctx.tsumo) fu += 10;
    if (ctx.tsumo) fu += 2;
    for (const s of trips) {
      let f = 2;
      if (isYaochu(s.kind)) f *= 2;
      if (s.concealed) f *= 2;
      if (s.type === 'kan') f *= 4;
      fu += f;
    }
    if (isDragon(pair)) fu += 2;
    if (pair === ctx.seatWind) fu += 2;
    if (pair === ctx.roundWind) fu += 2;
    if (wt === 'kanchan' || wt === 'penchan' || wt === 'tanki') fu += 2;
    fu = Math.ceil(fu / 10) * 10;
    if (fu === 20) fu = 30; // 鳴き平和形
  }
  const res = finish(ctx, y, [], fu, total);
  if (res) res.wait = wt;
  return res;
}

function evalChiitoi(ctx, total) {
  const ym = yakumanCommon(ctx, total);
  if (ym.length) return finish(ctx, [], ym, 0, total);
  const y = situationalYaku(ctx, true);
  y.push(['七対子', 2]);
  let allSimple = true, allYaochu = true;
  for (let k = 0; k < NUM_KINDS; k++) {
    if (!total[k]) continue;
    if (isYaochu(k)) allSimple = false; else allYaochu = false;
  }
  if (allSimple) y.push(['断幺九', 1]);
  if (allYaochu) y.push(['混老頭', 2]);
  const col = colorYaku(total, true);
  if (col) y.push(col);
  return finish(ctx, y, [], 25, total);
}

/**
 * 和了の評価。役がなければ null
 * ctx: {
 *   concealed: 手牌(和了牌込み)の枚数配列, melds: [{type:'chi'|'pon'|'minkan'|'kakan'|'ankan', kind}],
 *   winKind, tsumo, riichi(0|1|2), ippatsu, haitei, houtei, rinshan, chankan, tenhou, chiihou,
 *   seatWind, roundWind, doraKinds:[], uraKinds:[], aka, dealer
 * }
 */
export function evaluateWin(ctx) {
  const total = totalCounts(ctx);
  const menzen = ctx.melds.every((m) => m.type === 'ankan');
  let best = null;
  const c = ctx.concealed;
  if (ctx.melds.length === 0 && isKokushi(c)) {
    const ym = yakumanCommon(ctx, total).filter(([n]) => n === '天和' || n === '地和');
    ym.push(c[ctx.winKind] === 2 ? ['国士無双十三面', 2] : ['国士無双', 1]);
    return finish(ctx, [], ym, 0, total);
  }
  if (ctx.melds.length === 0 && isChiitoi(c)) best = better(best, evalChiitoi(ctx, total));
  for (const d of decompose(c)) {
    if (d.pair === ctx.winKind) best = better(best, evalRegular(ctx, d, -1, total, menzen));
    d.groups.forEach((g, i) => {
      const hit = g.type === 'tri' ? g.kind === ctx.winKind : (ctx.winKind >= g.kind && ctx.winKind <= g.kind + 2);
      if (hit) best = better(best, evalRegular(ctx, d, i, total, menzen));
    });
  }
  return best;
}

export { isTerminal };
