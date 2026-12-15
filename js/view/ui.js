// HTML の画面部品（ボタン・大きな文字・結果表示）
import { WIND_NAMES } from '../core/tiles.js';
import { LEVEL_NAMES } from '../core/ai.js';

const $ = (sel) => document.querySelector(sel);

export class UI {
  constructor(faceUrls, sound) {
    this.faceUrls = faceUrls;
    this.sound = sound;
    this.actions = $('#actions');
    this.choices = $('#choices');
    this.layer = $('#announce-layer');
  }

  tileImg(tile, cls = '') {
    const el = document.createElement('span');
    el.className = `tile-img ${cls}`;
    if (tile) el.style.backgroundImage = `url(${this.faceUrls.get(`${tile.kind}${tile.red ? 'r' : ''}`)})`;
    else el.classList.add('back');
    return el;
  }

  // ---------- ボタン ----------
  /** buttons: [{label, style:'gold'|'blue'|'red', onClick}] */
  showButtons(buttons) {
    this.actions.innerHTML = '';
    for (const b of buttons) {
      const el = document.createElement('button');
      el.className = `act-btn ${b.style || 'gold'}`;
      el.textContent = b.label;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.sound.play('button');
        b.onClick();
      });
      this.actions.appendChild(el);
    }
  }

  clearButtons() {
    this.actions.innerHTML = '';
    this.choices.innerHTML = '';
  }

  /** 候補を牌の形で並べる。sets: [[tile,...]] */
  showChoices(sets, onPick) {
    this.choices.innerHTML = '';
    sets.forEach((tiles, i) => {
      const el = document.createElement('button');
      el.className = 'choice';
      for (const t of tiles) el.appendChild(this.tileImg(t.tile || t, t.called ? 'called' : ''));
      el.addEventListener('click', (e) => { e.stopPropagation(); this.sound.play('button'); onPick(i); });
      this.choices.appendChild(el);
    });
  }

  // ---------- 大きな文字 ----------
  announce(text, { x, y, size = 'big', color = 'gold', duration = 1300 } = {}) {
    const el = document.createElement('div');
    el.className = `announce ${size} ${color}`;
    el.style.left = `${x ?? window.innerWidth / 2}px`;
    el.style.top = `${y ?? window.innerHeight * 0.45}px`;
    el.style.animationDuration = `${duration}ms`;
    el.innerHTML = `<span class="txt"></span><span class="flash"></span>`;
    el.querySelector('.txt').textContent = text;
    this.layer.appendChild(el);
    setTimeout(() => el.remove(), duration + 50);
  }

  toast(text, ms = 1600) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ---------- 席の名札 ----------
  updateSeats(game, turn) {
    for (let s = 0; s < 4; s++) {
      const el = document.querySelector(`.seat-label[data-seat="${s}"]`);
      const p = game.players[s];
      const wind = game.seatWind(s) - 27;
      el.classList.toggle('dealer', s === game.dealer);
      el.classList.toggle('turn', s === turn);
      const lv = s === 0 ? '' : LEVEL_NAMES[game.settings.levels[s - 1]];
      const sub = p.riichi ? '<div class="lv riichi">リーチ</div>' : (lv ? `<div class="lv">${lv}</div>` : '');
      el.innerHTML = `<div class="badge">${WIND_NAMES[wind]}</div><div class="names"><div class="name">${p.name}</div>${sub}</div>`;
    }
  }

  // ---------- 結果 ----------
  handRow(hand, melds, winTile, small = false) {
    const row = document.createElement('div');
    row.className = 'res-hand';
    for (const t of hand) row.appendChild(this.tileImg(t));
    if (winTile) row.appendChild(this.tileImg(winTile, 'win'));
    for (const m of melds) {
      const g = document.createElement('div');
      g.className = 'meld';
      const tiles = m.tiles.filter((t) => t !== m.added);
      tiles.forEach((t, i) => {
        const down = m.type === 'ankan' && (i === 0 || i === 3);
        g.appendChild(down ? this.tileImg(null) : this.tileImg(t, t === m.called ? 'side' : ''));
      });
      if (m.added) g.appendChild(this.tileImg(m.added, 'side'));
      row.appendChild(g);
    }
    if (small) row.classList.add('small');
    return row;
  }

  scoresBlock(game, info, final = false, ranking = null) {
    const box = document.createElement('div');
    box.className = 'res-scores';
    const order = ranking || [0, 1, 2, 3];
    order.forEach((s, idx) => {
      const d = info ? info.deltas[s] : 0;
      const el = document.createElement('div');
      el.className = 'res-score';
      const wind = WIND_NAMES[game.seatWind(s) - 27];
      el.innerHTML = `${final ? `<div class="rank">${idx + 1}位</div>` : ''}
        <div class="nm">${final ? '' : `${wind}　`}${game.players[s].name}</div>
        <div class="pt">${game.players[s].score}</div>
        ${!final && d ? `<div class="${d > 0 ? 'plus' : 'minus'}">${d > 0 ? '+' : ''}${d}</div>` : (final ? '' : '<div>±0</div>')}`;
      box.appendChild(el);
    });
    return box;
  }

  showResult(game, info) {
    return new Promise((resolve) => {
      const modal = $('#result');
      const panel = modal.querySelector('.panel');
      panel.innerHTML = '';
      const title = document.createElement('div');
      title.className = 'res-title';
      title.innerHTML = `<span class="txt">${info.type === 'ron' ? (info.winners.length > 1 ? 'ダブロン' : 'ロン') : info.type === 'tsumo' ? 'ツモ' : '流局'}</span>`;
      if (info.type === 'ron' && info.winners.length === 3) title.querySelector('.txt').textContent = 'トリプルロン';
      panel.appendChild(title);

      if (info.type === 'ryukyoku') {
        const grid = document.createElement('div');
        grid.className = 'res-tenpai';
        game.players.forEach((p, s) => {
          const row = document.createElement('div');
          row.className = 'row';
          row.innerHTML = `<div>${p.name}　<span class="${info.tenpai[s] ? 'tp' : 'nt'}">${info.tenpai[s] ? '聴牌' : '不聴'}</span></div>`;
          if (info.tenpai[s]) row.appendChild(this.handRow(p.hand, p.melds, null, true));
          grid.appendChild(row);
        });
        panel.appendChild(grid);
      } else {
        for (const w of info.winners) {
          const box = document.createElement('div');
          box.className = 'res-winner';
          const head = document.createElement('div');
          head.className = 'res-head';
          const who = document.createElement('div');
          who.className = 'res-who';
          const fromTxt = info.type === 'ron' ? `${game.players[info.from].name} から` : '';
          who.innerHTML = `${game.players[w.seat].name}<small>${fromTxt}</small>`;
          head.appendChild(who);
          const dora = document.createElement('div');
          dora.className = 'res-dora';
          const addDora = (label, tiles) => {
            const d = document.createElement('div');
            d.textContent = label;
            const ts = document.createElement('span'); ts.className = 'tiles';
            for (const t of tiles) ts.appendChild(this.tileImg(t));
            d.appendChild(ts);
            dora.appendChild(d);
          };
          addDora('ドラ', info.dora);
          if (w.result.yaku.some((y) => y.name === '裏ドラ')) addDora('裏ドラ', info.ura);
          head.appendChild(dora);
          box.appendChild(head);
          box.appendChild(this.handRow(w.hand, w.melds, w.winTile));
          const yaku = document.createElement('div');
          yaku.className = 'res-yaku';
          for (const y of w.result.yaku) {
            const r = document.createElement('div');
            r.innerHTML = `<span></span><span class="han">${typeof y.han === 'number' ? `${y.han}翻` : y.han}</span>`;
            r.firstChild.textContent = y.name;
            yaku.appendChild(r);
          }
          box.appendChild(yaku);
          const pts = document.createElement('div');
          pts.className = 'res-points';
          const r = w.result;
          const val = info.type === 'ron' ? `${r.ron}点`
            : (w.seat === game.dealer ? `${r.tsumoAll}点オール` : `${r.tsumoChild}・${r.tsumoDealer}点`);
          const fuHan = r.yakuman ? "" : `${r.fu}符 ${r.han}翻　`;
          pts.innerHTML = `${fuHan}${r.label ? `<span class="lbl">${r.label}</span>` : ''}${val}`;
          box.appendChild(pts);
          panel.appendChild(box);
        }
      }
      panel.appendChild(this.scoresBlock(game, info));
      const btns = document.createElement('div');
      btns.className = 'panel-buttons';
      const ok = document.createElement('button');
      ok.className = 'big-btn gold small';
      ok.textContent = 'OK';
      btns.appendChild(ok);
      panel.appendChild(btns);
      modal.classList.remove('hidden');
      const done = () => {
        modal.classList.add('hidden');
        this.sound.play('button');
        resolve();
      };
      ok.addEventListener('click', done, { once: true });
    });
  }

  showFinal(game, ranking) {
    return new Promise((resolve) => {
      const modal = $('#result');
      const panel = modal.querySelector('.panel');
      panel.innerHTML = '<div class="res-title"><span class="txt">終局</span></div>';
      panel.appendChild(this.scoresBlock(game, null, true, ranking));
      const btns = document.createElement('div');
      btns.className = 'panel-buttons';
      const ok = document.createElement('button');
      ok.className = 'big-btn gold small';
      ok.textContent = 'タイトルへ';
      btns.appendChild(ok);
      panel.appendChild(btns);
      modal.classList.remove('hidden');
      ok.addEventListener('click', () => { modal.classList.add('hidden'); resolve(); }, { once: true });
    });
  }
}
