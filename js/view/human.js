// 人間（自分）の操作
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class HumanController {
  constructor(ui, table, sound) {
    this.ui = ui;
    this.table = table;
    this.sound = sound;
    this.isHuman = true;
    this.pickHandler = null; // 牌がクリックされたときの処理
    this.allowed = new Set();
  }

  // 3D の牌がクリック/タップされた（確定）
  onTilePicked(id) {
    if (this.pickHandler && this.allowed.has(id)) this.pickHandler(id);
  }

  setAllowed(game, ids) {
    this.allowed = new Set(ids);
    const hand = game.players[0].hand.map((t) => t.id);
    this.table.disabled = new Set(hand.filter((id) => !this.allowed.has(id)));
    this.table.applyTints();
  }

  finish(game) {
    this.pickHandler = null;
    this.allowed = new Set();
    this.table.disabled = new Set();
    this.table.selectedId = null;
    this.table.applyTints();
    this.ui.clearButtons();
  }

  async chooseTurnAction(game, seat, opts) {
    const p = game.players[seat];
    // 立直中でツモ・カンがない場合は自動でツモ切り
    if (opts.inRiichi && !opts.tsumo && !opts.ankan.length) {
      await sleep(550);
      return { type: 'discard', tileId: p.drawn.id };
    }
    return new Promise((resolve) => {
      const done = (action) => { this.finish(game); resolve(action); };
      const normalAllowed = opts.inRiichi
        ? [p.drawn.id]
        : p.hand.filter((t) => !opts.forbidden.includes(t.kind)).map((t) => t.id);
      const allowed = normalAllowed.length ? normalAllowed : p.hand.map((t) => t.id);

      const mainButtons = () => {
        const b = [];
        if (opts.tsumo) b.push({ label: 'ツモ', style: 'red', onClick: () => done({ type: 'tsumo' }) });
        if (opts.riichi.length) b.push({ label: 'リーチ', style: 'gold', onClick: riichiMode });
        const kans = [...opts.ankan.map((k) => ({ type: 'ankan', kind: k })), ...opts.kakan.map((k) => ({ type: 'kakan', kind: k }))];
        if (kans.length) b.push({ label: 'カン', style: 'gold', onClick: () => kanSelect(kans) });
        if (b.length) {
          b.push({
            label: 'パス',
            style: 'blue',
            onClick: () => {
              this.ui.clearButtons();
              if (opts.inRiichi) done({ type: 'discard', tileId: p.drawn.id });
            },
          });
        }
        this.ui.showButtons(b);
        this.setAllowed(game, allowed);
        this.pickHandler = (id) => done({ type: 'discard', tileId: id });
      };

      const riichiMode = () => {
        this.ui.toast('リーチ：切る牌を選んでください');
        this.setAllowed(game, opts.riichi);
        this.ui.showButtons([{ label: 'キャンセル', style: 'blue', onClick: mainButtons }]);
        this.pickHandler = (id) => done({ type: 'discard', tileId: id, riichi: true });
      };

      const kanSelect = (kans) => {
        if (kans.length === 1) { done(kans[0]); return; }
        const sets = kans.map((k) => p.hand.filter((t) => t.kind === k.kind).slice(0, 1));
        this.ui.showChoices(sets, (i) => done(kans[i]));
      };

      mainButtons();
    });
  }

  async chooseReaction(game, seat, opts) {
    const p = game.players[seat];
    if (p.riichi && !opts.ron) return { type: 'pass' };
    return new Promise((resolve) => {
      const done = (a) => { this.finish(game); resolve(a); };
      const tileOf = (id) => game.tiles[id];
      const b = [];
      if (opts.ron) b.push({ label: 'ロン', style: 'red', onClick: () => done({ type: 'ron' }) });
      if (opts.minkan) b.push({ label: 'カン', style: 'gold', onClick: () => done({ type: 'minkan' }) });
      if (opts.pon.length) {
        b.push({
          label: 'ポン',
          style: 'gold',
          onClick: () => {
            if (opts.pon.length === 1) return done({ type: 'pon', tiles: opts.pon[0] });
            this.ui.showChoices(opts.pon.map((v) => [...v.map(tileOf), { tile: opts.tile, called: true }]), (i) => done({ type: 'pon', tiles: opts.pon[i] }));
            return null;
          },
        });
      }
      if (opts.chi.length) {
        b.push({
          label: 'チー',
          style: 'gold',
          onClick: () => {
            if (opts.chi.length === 1) return done({ type: 'chi', tiles: opts.chi[0] });
            // 候補を牌の形で表示
            const sets = opts.chi.map((v) => {
              const ts = [...v.map(tileOf), opts.tile].sort((a, c) => a.kind - c.kind);
              return ts.map((t) => (t === opts.tile ? { tile: t, called: true } : t));
            });
            this.ui.showChoices(sets, (i) => done({ type: 'chi', tiles: opts.chi[i] }));
            return null;
          },
        });
      }
      b.push({ label: 'パス', style: 'blue', onClick: () => done({ type: 'pass' }) });
      this.ui.showButtons(b);
    });
  }
}
