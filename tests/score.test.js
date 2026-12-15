import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateWin } from '../js/core/score.js';
import { shanten, waits } from '../js/core/hand.js';

// "123m456p789s11z" のような表記 → kind の配列
function parse(str) {
  const out = [];
  const base = { m: 0, p: 9, s: 18, z: 27 };
  let nums = [];
  for (const ch of str) {
    if (/[0-9]/.test(ch)) nums.push(+ch);
    else { for (const n of nums) out.push(base[ch] + (n === 0 ? 5 : n) - 1); nums = []; }
  }
  return out;
}
const counts = (str) => { const c = new Array(34).fill(0); for (const k of parse(str)) c[k]++; return c; };

function ev(hand, win, extra = {}) {
  return evaluateWin({
    concealed: counts(hand), melds: [], winKind: parse(win)[0], tsumo: false, riichi: 0,
    seatWind: 28, roundWind: 27, doraKinds: [], uraKinds: [], aka: 0, dealer: false, ...extra,
  });
}
const names = (r) => r.yaku.map((y) => y.name);

test('向聴数', () => {
  assert.equal(shanten(counts('123m456p789s11222z'), 0), -1);
  assert.equal(shanten(counts('123m456p789s1122z'), 0), 0);
  assert.equal(shanten(counts('19m19p19s1234567z'), 0), 0);
  assert.equal(shanten(counts('1122m3344p5566s7z'), 0), 0);
});

test('待ち：お手本画面の牌姿（5萬切り後）は 1筒4筒 待ち', () => {
  const w = waits(counts('11166m23345p777s'), 0);
  assert.deepEqual(w, [9, 12]);
});

test('立直平和ロン 子 30符', () => {
  const r = ev('234m456p678s22345s', '5s', { riichi: 1 });
  assert.ok(names(r).includes('平和'));
  assert.ok(names(r).includes('断幺九'));
  assert.equal(r.fu, 30);
  // 立直+平和+断幺九 = 3翻30符 = 3900
  assert.equal(r.ron, 3900);
});

test('役なしは null', () => {
  assert.equal(ev('123m456p789s234s11z', '1m'), null);
});

test('七対子 25符', () => {
  const r = ev('1133m5577p2299s11z', '1z', { riichi: 1 });
  assert.ok(names(r).includes('七対子'));
  assert.equal(r.fu, 25);
  assert.equal(r.ron, 3200);
});

test('国士無双', () => {
  const r = ev('19m19p19s12345677z', '1m');
  assert.equal(r.yakuman, 1);
  assert.equal(r.ron, 32000);
  // 13面待ちはダブル役満
  assert.equal(ev('19m19p19s12345677z', '7z').yakuman, 2);
});

test('四暗刻ツモ', () => {
  const r = ev('111m333p555s777s22z', '7s', { tsumo: true });
  assert.ok(names(r).includes('四暗刻'));
});

test('四暗刻のシャボロンは三暗刻対々和', () => {
  const r = ev('111m333p555s777s22z', '7s');
  assert.ok(names(r).includes('三暗刻'));
  assert.ok(names(r).includes('対々和'));
});

test('鳴き役牌 30符1翻 1000点', () => {
  const r = evaluateWin({
    concealed: counts('234m456p789s55s'), melds: [{ type: 'pon', kind: 33 }], winKind: parse('9s')[0],
    tsumo: false, riichi: 0, seatWind: 28, roundWind: 27, doraKinds: [], uraKinds: [], aka: 0, dealer: false,
  });
  assert.ok(names(r).includes('役牌 中'));
  assert.equal(r.han, 1);
  assert.equal(r.fu, 30);
  assert.equal(r.ron, 1000);
});

test('親の跳満', () => {
  const r = ev('1112345678999m5m', '5m', { dealer: true });
  // 九蓮宝燈
  assert.equal(r.yakuman >= 1, true);
});

test('清一色', () => {
  const r = ev('12223345678999p', '9p');
  assert.ok(names(r).includes('清一色'));
});
