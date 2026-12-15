// CPU 4人で対局を自動で回し、進行が破綻しないか確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/core/game.js';
import { CpuController } from '../js/core/ai.js';
import { makeRng } from '../js/core/tiles.js';

async function playOne(seed, levels, length = 'hanchan') {
  const rng = makeRng(seed + 7);
  const ctrls = levels.map((lv) => new CpuController(lv, { rng }));
  const stats = { ron: 0, tsumo: 0, ryukyoku: 0, calls: 0, riichi: 0, yaku: {} };
  const g = new Game({ aka: true, length, seed }, ctrls, {
    async call() { stats.calls++; },
    async announce(_g, _s, kind) { if (kind === 'riichi') stats.riichi++; },
    async roundEnd(game, info) {
      stats[info.type]++;
      if (info.winners) for (const w of info.winners) for (const y of w.result.yaku) stats.yaku[y.name] = (stats.yaku[y.name] || 0) + 1;
      // 点数の合計は供託分を除いて保存される
      const total = game.players.reduce((a, p) => a + p.score, 0) + game.sticks * 1000;
      assert.equal(total, 100000, `点数の合計が合わない seed=${seed}`);
      // 手牌の枚数チェック
      for (const p of game.players) {
        const n = p.hand.length + p.melds.reduce((a, m) => a + Math.min(3, m.tiles.length), 0);
        assert.ok(n === 13 || n === 14, `手牌枚数が不正 seat=${p.seat} n=${n}`);
      }
    },
  });
  await g.run();
  return { g, stats };
}

test('CPU同士で半荘を30回', async () => {
  const agg = { ron: 0, tsumo: 0, ryukyoku: 0, calls: 0, riichi: 0, yaku: {} };
  const t0 = Date.now();
  for (let i = 0; i < 30; i++) {
    const { stats } = await playOne(1000 + i, [i % 5, (i + 1) % 5, (i + 2) % 5, (i + 3) % 5]);
    for (const k of ['ron', 'tsumo', 'ryukyoku', 'calls', 'riichi']) agg[k] += stats[k];
    for (const [k, v] of Object.entries(stats.yaku)) agg.yaku[k] = (agg.yaku[k] || 0) + v;
  }
  console.log(JSON.stringify({ ...agg, ms: Date.now() - t0 }));
});

test('強さの比較（達人3人 vs 入門1人 の平均点）', async () => {
  const sums = [0, 0, 0, 0];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const levels = [4, 4, 4, 4];
    levels[i % 4] = 0;
    const { g } = await playOne(5000 + i, levels, 'tonpu');
    g.players.forEach((p, s) => { sums[s === i % 4 ? 0 : 1] += p.score; });
  }
  const beginner = sums[0] / N, master = sums[1] / (N * 3);
  console.log(JSON.stringify({ beginner, master }));
  assert.ok(master > beginner, '達人のほうが平均点が高いはず');
});
