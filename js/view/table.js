// 3D の卓・牌・カメラ・アニメーション
import * as THREE from 'three';
import { feltCanvas, woodCanvas, tileBodyColor } from './textures.js';
import { WIND_NAMES } from '../core/tiles.js';

// 牌の寸法（幅を1とした単位）
export const TW = 1.0;
export const TH = 1.34;
export const TT = 0.8;
const CH = 0.05; // 面取り
const WHITE_T = 0.52;
const BLUE_T = TT - WHITE_T;
const GAP = 0.025;

const TABLE_HALF = 12.6;
const RIVER_Z = 3.6;
const HAND_Z = 9.75;
const MY_HAND_Z = 10.2;
const MY_SCALE = 1.32;
const MY_TILT = THREE.MathUtils.degToRad(50);
const MELD_RIGHT = 11.6;
// 山：各家の前に17幢×2段。牌は少し小さめ（WS 倍）にして、河と手牌のあいだに置く
const WALL_Z = 8.3;
const WS = 0.8;
// 山を取る向き（上から見て時計回り）に並べた各家の山：自分 → 上家 → 対面 → 下家
const WALL_SEATS = [0, 3, 2, 1];
const MY_MELD_RIGHT = 12.4;

const Y = new THREE.Vector3(0, 1, 0);
const qFrom = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const Q_FLAT = qFrom(-Math.PI / 2, 0, 0);
const Q_DOWN = qFrom(Math.PI / 2, 0, 0);
const Q_SIDE = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2).multiply(Q_FLAT);
const Q_STAND = new THREE.Quaternion();
const Q_MY = qFrom(-MY_TILT, 0, 0);
const Q_SEAT = [0, 1, 2, 3].map((s) => new THREE.Quaternion().setFromAxisAngle(Y, (s * Math.PI) / 2));
const Q_SEAT_INV = Q_SEAT.map((q) => q.clone().invert());

function chamferBoxGeometry(w, h, d, c, corner = c * 0.9) {
  const x = w / 2 - c, y = h / 2 - c, k = corner;
  const s = new THREE.Shape();
  s.moveTo(-x + k, -y);
  s.lineTo(x - k, -y);
  s.lineTo(x, -y + k);
  s.lineTo(x, y - k);
  s.lineTo(x - k, y);
  s.lineTo(-x + k, y);
  s.lineTo(-x, y - k);
  s.lineTo(-x, -y + k);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1, curveSegments: 1,
  });
  geo.translate(0, 0, -(d - 2 * c) / 2);
  geo.computeVertexNormals();
  return geo;
}

const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeIn = (t) => t * t;

export class Table3D {
  constructor(container, faces) {
    this.container = container;
    this.faces = faces;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1210');
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 1, 200);
    this.camTarget = new THREE.Vector3(0, 0, 1.45);
    this.camBase = new THREE.Vector3(0, 24.2, 20.2);

    this.tiles = new Map();
    this.anims = new Set();
    this.shakeT = 0;
    this.shakeAmp = 0;
    this.hoverId = null;
    this.selectedId = null;
    this.disabled = new Set();
    this.highlightKind = null;
    this.onLand = null; // 着地時のコールバック（効果音）

    this.buildLights();
    this.buildTable();
    this.buildPanel();
    this.buildTileAssets();

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    this.lastT = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- 構築 ----------
  buildLights() {
    const hemi = new THREE.HemisphereLight('#fff6e8', '#20372f', 1.05);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff3df', 2.1);
    key.position.set(-7, 26, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 5; sc.far = 60;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key);
    this.scene.add(key.target);
    const fill = new THREE.DirectionalLight('#cfe6ff', 0.55);
    fill.position.set(10, 12, 18);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight('#ffffff', 0.35);
    rim.position.set(0, 10, -20);
    this.scene.add(rim);
  }

  buildTable() {
    const feltTex = new THREE.CanvasTexture(feltCanvas(1024, TABLE_HALF));
    feltTex.colorSpace = THREE.SRGBColorSpace;
    feltTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const felt = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_HALF * 2, TABLE_HALF * 2),
      new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.95, metalness: 0 }),
    );
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    this.scene.add(felt);

    const woodTex = new THREE.CanvasTexture(woodCanvas());
    woodTex.colorSpace = THREE.SRGBColorSpace;
    woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
    const wood = new THREE.MeshPhysicalMaterial({
      map: woodTex, roughness: 0.42, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.35, color: '#c9a58a',
    });
    const fw = 2.4, fh = 1.1;
    const geo = chamferBoxGeometry(TABLE_HALF * 2 + fw * 2, fw, fh, 0.22, 0.01);
    for (let s = 0; s < 4; s++) {
      const m = new THREE.Mesh(geo, wood);
      m.rotation.x = -Math.PI / 2;
      const g = new THREE.Group();
      m.position.set(0, fh / 2 - 0.35, TABLE_HALF + fw / 2);
      g.add(m);
      g.rotation.y = (s * Math.PI) / 2;
      m.receiveShadow = true;
      m.castShadow = true;
      this.scene.add(g);
    }
    // 床
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: '#0e1513', roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3;
    this.scene.add(floor);
  }

  buildPanel() {
    const size = 6.3;
    const body = new THREE.Mesh(
      chamferBoxGeometry(size, size, 0.42, 0.12, 0.5),
      new THREE.MeshPhysicalMaterial({ color: '#1b2126', roughness: 0.35, metalness: 0.3, clearcoat: 0.8 }),
    );
    body.rotation.x = -Math.PI / 2;
    body.position.y = 0.21;
    body.castShadow = true;
    body.receiveShadow = true;
    this.scene.add(body);
    this.panelCanvas = document.createElement('canvas');
    this.panelCanvas.width = this.panelCanvas.height = 1024;
    this.panelTex = new THREE.CanvasTexture(this.panelCanvas);
    this.panelTex.colorSpace = THREE.SRGBColorSpace;
    this.panelTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(size - 0.3, size - 0.3),
      new THREE.MeshStandardMaterial({ map: this.panelTex, roughness: 0.5, emissive: '#ffffff', emissiveMap: this.panelTex, emissiveIntensity: 0.55 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.425;
    this.scene.add(top);
    this.drawPanel(null);
  }

  buildTileAssets() {
    this.geoWhite = chamferBoxGeometry(TW, TH, WHITE_T, CH);
    this.geoWhite.translate(0, 0, TT / 2 - WHITE_T / 2);
    this.geoBlue = chamferBoxGeometry(TW, TH, BLUE_T, CH);
    this.geoBlue.translate(0, 0, -TT / 2 + BLUE_T / 2);
    this.geoFace = new THREE.PlaneGeometry(TW - 2 * CH - 0.02, TH - 2 * CH - 0.02);
    this.geoFace.translate(0, 0, TT / 2 + 0.002);
    this.matWhite = new THREE.MeshPhysicalMaterial({ color: tileBodyColor('white'), roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25 });
    this.matBlue = new THREE.MeshPhysicalMaterial({ color: '#6fbfe9', roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25 });
    this.faceTex = new Map();
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    for (const [key, canvas] of this.faces) {
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = aniso;
      this.faceTex.set(key, t);
    }
  }

  // 牌のデザインを切り替える（絵柄のキャンバスは描き直し済みのものを使う）
  setTileTheme(theme) {
    this.matWhite.color.set(tileBodyColor(theme));
    for (const t of this.faceTex.values()) t.needsUpdate = true;
  }

  setTiles(tileSet) {
    for (const t of this.tiles.values()) this.scene.remove(t.group);
    this.tiles.clear();
    for (const tile of tileSet) {
      const g = new THREE.Group();
      const w = new THREE.Mesh(this.geoWhite, this.matWhite);
      const b = new THREE.Mesh(this.geoBlue, this.matBlue);
      const faceMat = new THREE.MeshPhysicalMaterial({
        map: this.faceTex.get(`${tile.kind}${tile.red ? 'r' : ''}`), roughness: 0.6, specularIntensity: 0.35,
        polygonOffset: true, polygonOffsetFactor: -1,
      });
      const f = new THREE.Mesh(this.geoFace, faceMat);
      w.castShadow = b.castShadow = true;
      w.receiveShadow = b.receiveShadow = f.receiveShadow = true;
      g.add(w, b, f);
      g.visible = false;
      for (const m of [w, b, f]) m.userData.tileId = tile.id;
      this.scene.add(g);
      this.tiles.set(tile.id, { tile, group: g, faceMat, target: null });
    }
  }

  // ---------- 画面サイズ ----------
  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 横長の画面ではそのまま、縦に近い画面では卓が収まるよう視野を広げる
    const baseAspect = 1.78;
    const vfov = 38;
    if (this.camera.aspect >= baseAspect) this.camera.fov = vfov;
    else {
      const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(vfov / 2)) * baseAspect);
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) / this.camera.aspect));
    }
    this.camera.updateProjectionMatrix();
    // 横に長い画面（スマホ横向き）では手牌を大きくして押しやすくする
    this.myScale = MY_SCALE * THREE.MathUtils.clamp(this.camera.aspect / baseAspect, 1, 1.25);
    if (this.lastGame) this.layout(this.lastGame, { fast: true });
  }

  // ---------- 毎フレーム ----------
  frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    for (const a of [...this.anims]) this.stepAnim(a, dt);
    const cam = this.camera;
    if (this.orbit) {
      this.orbitA = (this.orbitA || 0) + dt * 0.07;
      cam.position.set(Math.sin(this.orbitA) * 27, 17, Math.cos(this.orbitA) * 27);
    } else cam.position.copy(this.camBase);
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const k = Math.max(0, this.shakeT / this.shakeDur) * this.shakeAmp;
      cam.position.x += (Math.random() - 0.5) * k;
      cam.position.y += (Math.random() - 0.5) * k;
      cam.position.z += (Math.random() - 0.5) * k * 0.5;
    }
    cam.lookAt(this.orbit ? new THREE.Vector3(0, -1, 0) : this.camTarget);
    this.renderer.render(this.scene, cam);
  }

  shake(amp = 0.5, dur = 0.45) {
    this.shakeAmp = amp;
    this.shakeDur = dur;
    this.shakeT = dur;
  }

  stepAnim(a, dt) {
    a.t += dt;
    if (a.t < a.delay) return;
    const u = Math.min(1, (a.t - a.delay) / a.dur);
    const g = a.entry.group;
    const { from, to } = a;
    if (a.kind === 'slide') {
      const e = easeOut(u);
      g.position.lerpVectors(from.pos, to.pos, e);
      g.quaternion.slerpQuaternions(from.quat, to.quat, e);
      g.scale.setScalar(from.scale + (to.scale - from.scale) * e);
    } else if (a.kind === 'arc') {
      // 持ち上げ → 移動 → カチッと置く
      const up = 0.22, down = 0.2;
      let lift, m;
      if (u < up) { lift = easeOut(u / up); m = 0; }
      else if (u < 1 - down) { lift = 1; m = easeInOut((u - up) / (1 - up - down)); }
      else { lift = 1 - easeIn((u - (1 - down)) / down); m = 1; }
      g.position.lerpVectors(from.pos, to.pos, m);
      g.position.y += lift * a.lift;
      const r = Math.min(1, u / (1 - down));
      g.quaternion.slerpQuaternions(from.quat, to.quat, easeInOut(r));
      g.scale.setScalar(from.scale + (to.scale - from.scale) * m);
    } else if (a.kind === 'drop') {
      // 上から落ちてきて置かれる
      const e = u < 0.55 ? easeOut(u / 0.55) : 1;
      const d = u < 0.55 ? 0 : easeIn((u - 0.55) / 0.45);
      g.position.copy(to.pos);
      g.position.y += a.lift * (1 - d) + (1 - e) * 0.3;
      g.position.z += (1 - e) * a.slide.z;
      g.position.x += (1 - e) * a.slide.x;
      g.quaternion.copy(to.quat);
      g.scale.setScalar(to.scale);
    }
    if (u >= 1) {
      g.position.copy(to.pos);
      g.quaternion.copy(to.quat);
      g.scale.setScalar(to.scale);
      this.anims.delete(a);
      a.entry.anim = null;
      if (a.land && this.onLand) this.onLand(a.land);
      a.resolve();
    }
  }

  animate(entry, to, opts = {}) {
    const g = entry.group;
    if (entry.anim) { this.anims.delete(entry.anim); entry.anim.resolve(); }
    const from = { pos: g.position.clone(), quat: g.quaternion.clone(), scale: g.scale.x };
    return new Promise((resolve) => {
      const a = {
        entry, from, to, t: 0, delay: opts.delay || 0, dur: opts.dur || 0.18, kind: opts.kind || 'slide',
        lift: opts.lift || 0, land: opts.land || null, slide: opts.slide || new THREE.Vector3(), resolve,
      };
      entry.anim = a;
      this.anims.add(a);
    });
  }

  // ---------- 配置 ----------
  // seat ローカル座標 → ワールド
  place(seat, x, y, z, q, scale = 1) {
    const pos = new THREE.Vector3(x, y, z).applyQuaternion(Q_SEAT[seat]);
    const quat = Q_SEAT[seat].clone().multiply(q);
    return { pos, quat, scale };
  }

  computeTargets(game) {
    const T = new Map();
    if (!game || !game.dead) return T;
    for (const p of game.players) {
      const s = p.seat;
      // 副露（右端から左へ）
      const meldRight = s === 0 ? MY_MELD_RIGHT : MELD_RIGHT;
      const meldZ = s === 0 ? MY_HAND_Z + 0.55 : HAND_Z + 0.25;
      let cursor = meldRight;
      for (const m of p.melds) {
        const items = this.meldItems(m);
        const width = items.reduce((a, it) => a + (it.side ? TH : TW) + GAP, 0);
        let x = cursor - width;
        for (const it of items) {
          const w = it.side ? TH : TW;
          const cx = x + w / 2;
          if (it.side) {
            const zc = meldZ + (TH - TW) / 2;
            T.set(it.tile.id, this.place(s, cx, TT / 2, zc, Q_SIDE));
            if (it.added) T.set(it.added.id, this.place(s, cx, TT / 2, zc - TW - GAP, Q_SIDE));
          } else {
            T.set(it.tile.id, this.place(s, cx, TT / 2, meldZ, it.down ? Q_DOWN : Q_FLAT));
          }
          x += w + GAP;
        }
        cursor -= width + 0.3;
      }
      // 手牌
      const drawn = p.drawn && p.hand.includes(p.drawn) ? p.drawn : null;
      // 配牌の途中は、まだ配られていない牌を山に残す
      const dealing = this.dealStage != null && game.liveOrder;
      const hand = p.hand.filter((t) => t !== drawn && (!dealing || this.dealStageOf(game, t.id) < this.dealStage));
      if (s === 0) {
        const sc = this.myScale || MY_SCALE;
        const step = (TW + GAP) * sc;
        const total = (hand.length + (drawn ? 1 : 0)) * step + (drawn ? 0.4 * sc : 0);
        const k = sc / MY_SCALE;
        // 上家（左）の副露が手前の左端に並ぶので、そのときは手牌を右へ寄せる
        const leftLimit = game.players[3].melds.length ? -8.7 : -10.2 * k;
        let x0 = Math.min(-8.4 * k, cursor - 0.6 - total);
        x0 = Math.max(x0, leftLimit);
        const yBase = (TH / 2) * Math.cos(MY_TILT) * sc + (TT / 2) * Math.sin(MY_TILT) * sc;
        const place = (t, i, extra) => {
          let y = yBase, z = MY_HAND_Z;
          if (t.id === this.selectedId) { y += 0.5; z -= 0.2; }
          else if (t.id === this.hoverId) { y += 0.28; z -= 0.1; }
          T.set(t.id, this.place(0, x0 + i * step + step / 2 + extra, y, z, Q_MY, sc));
        };
        hand.forEach((t, i) => place(t, i, 0));
        if (drawn) place(drawn, hand.length, 0.4 * sc);
      } else {
        const step = TW + GAP;
        const x0 = -7.2;
        const open = this.openSeats && this.openSeats.has(s);
        const q = open ? Q_FLAT : Q_STAND;
        const y = open ? TT / 2 : TH / 2;
        hand.forEach((t, i) => T.set(t.id, this.place(s, x0 + i * step + step / 2, y, HAND_Z, q)));
        if (drawn) T.set(drawn.id, this.place(s, x0 + hand.length * step + 0.35 + step / 2, y, HAND_Z, q));
      }
      // 河（riverToMe のときは、相手の捨て牌も自分から読める向きに置く）
      const toMe = this.riverToMe && s !== 0;
      const odd = toMe && s % 2 === 1;
      const qN = toMe ? Q_SEAT_INV[s].clone().multiply(Q_FLAT) : Q_FLAT;
      const qS = toMe ? (odd ? Q_FLAT : Q_SEAT_INV[s].clone().multiply(Q_SIDE)) : Q_SIDE;
      const wN = odd ? TH : TW, dN = odd ? TW : TH;
      const wS = odd ? TW : TH, dS = odd ? TH : TW;
      const x0 = -3 * (wN + GAP);
      let col = 0, row = 0, cursorX = x0;
      let sidePending = false;
      for (const d of p.discards) {
        const side = d.riichi || sidePending;
        if (d.taken) {
          if (d.riichi) sidePending = true;
          continue;
        }
        sidePending = false;
        const w = side ? wS : wN;
        const dep = side ? dS : dN;
        // 行の奥行きは TH。牌は手前側（打った人の側）にそろえる
        const zRow = RIVER_Z + row * (TH + GAP) + TH / 2 + (TH - dep) / 2;
        T.set(d.tile.id, this.place(s, cursorX + w / 2, TT / 2, zRow, side ? qS : qN));
        cursorX += w + GAP;
        col++;
        if (col === 6 && row < 2) { col = 0; row++; cursorX = x0; }
      }
    }
    // 山と王牌。配られた・ツモられた牌は手牌などに入っているので、残っている牌だけが山に並ぶ
    if (game.liveOrder && game.dice) {
      const W = this.wallInfo(game);
      const put = (t, r, top, faceUp) => {
        if (T.has(t.id)) return;
        const w = this.wallSlot(r, top);
        T.set(t.id, this.place(w.seat, w.x, w.y, WALL_Z, faceUp ? Q_FLAT : Q_DOWN, WS));
      };
      // ツモ山：割れ目から時計回りに、上の段 → 下の段の順で取る
      game.liveOrder.forEach((t, L) => put(t, W.b + Math.floor(L / 2), L % 2 === 0, false));
      // 王牌：割れ目の反対側の7幢。端の2幢が嶺上牌、3幢目の上がドラ表示牌（カンのたびに隣をめくる）、下が裏ドラ
      game.dead.forEach((t, d) => {
        if (d < 4) {
          if (d >= game.rinshanIdx) put(t, W.b - 1 - Math.floor(d / 2), d % 2 === 0, false);
        } else {
          const i = Math.floor((d - 4) / 2);
          const top = d % 2 === 0;
          put(t, W.b - 3 - i, top, top && i < game.doraCount);
        }
      });
    }
    return T;
  }

  // 山の割れ目（サイコロの目の合計で、親から数えた家の山を右端から数える）
  wallInfo(game) {
    if (this.wallCache && this.wallCache.live === game.liveOrder) return this.wallCache;
    const sum = game.dice[0] + game.dice[1];
    const owner = (game.dealer + sum - 1) % 4;
    const b = WALL_SEATS.indexOf(owner) * 17 + sum;
    const liveIdx = new Map(game.liveOrder.map((t, i) => [t.id, i]));
    this.wallCache = { live: game.liveOrder, b, liveIdx };
    return this.wallCache;
  }

  // 山を一周 68幢に番号を付けたときの r 番目の幢の位置（各家から見て右端が 0）
  wallSlot(r, top) {
    const rr = ((r % 68) + 68) % 68;
    const seat = WALL_SEATS[Math.floor(rr / 17)];
    const k = 16 - (rr % 17);
    return { seat, x: (k - 8) * (TW + GAP) * WS, y: (top ? 1.5 : 0.5) * TT * WS };
  }

  // 配牌で何回目に配られる牌か（0〜3。4枚ずつ3回と1枚ずつ1回）
  dealStageOf(game, id) {
    const L = this.wallInfo(game).liveIdx.get(id);
    if (L == null || L >= 52) return 0;
    return L < 48 ? Math.floor(L / 16) : 3;
  }

  meldItems(m) {
    const called = m.called;
    const own = m.tiles.filter((t) => t !== called && t !== m.added);
    if (m.type === 'ankan') {
      return m.tiles.map((t, i) => ({ tile: t, down: i === 0 || i === 3 }));
    }
    const items = own.sort((a, b) => a.kind - b.kind).map((t) => ({ tile: t }));
    const pos = m.from === 3 ? 0 : m.from === 2 ? 1 : items.length;
    items.splice(pos, 0, { tile: called, side: true, added: m.added });
    return items;
  }

  /**
   * game の状態に合わせて全ての牌を動かす
   * special: { draw: tileId, discard: tileId, call: [tileIds], instant }
   */
  layout(game, special = {}) {
    this.lastGame = game;
    const targets = this.computeTargets(game);
    const promises = [];
    for (const [id, entry] of this.tiles) {
      const to = targets.get(id);
      const g = entry.group;
      if (!to) {
        g.visible = false;
        entry.target = null;
        continue;
      }
      const prev = entry.target;
      entry.target = to;
      if (!g.visible || special.instant) {
        g.visible = true;
        g.position.copy(to.pos);
        g.quaternion.copy(to.quat);
        g.scale.setScalar(to.scale);
        if (special.draw === id) {
          promises.push(this.animate(entry, to, {
            kind: 'drop', dur: 0.42, lift: 1.3, land: 'draw', slide: new THREE.Vector3(0, 0, 0),
          }));
        }
        continue;
      }
      const same = prev && prev.pos.distanceToSquared(to.pos) < 1e-6 && Math.abs(prev.quat.dot(to.quat)) > 0.99999 && prev.scale === to.scale;
      if (same && !entry.anim) continue;
      if (same && entry.anim) continue;
      if (special.draw === id) {
        // 山から持ち上げて手元へ
        promises.push(this.animate(entry, to, { kind: 'arc', dur: 0.42, lift: 1.1, land: 'draw' }));
      } else if (special.deal) {
        const L = this.wallInfo(game).liveIdx.get(id) ?? 0;
        const block = L < 48 ? Math.floor(L / 4) % 4 : L - 48;
        promises.push(this.animate(entry, to, {
          kind: 'arc', dur: 0.34, lift: 0.7, delay: block * 0.1 + (L % 4) * 0.015, land: L % 4 === 0 ? 'draw' : null,
        }));
      } else if (special.discard === id) {
        promises.push(this.animate(entry, to, { kind: 'arc', dur: 0.5, lift: 1.6, land: 'discard' }));
      } else if (special.call && special.call.includes(id)) {
        promises.push(this.animate(entry, to, { kind: 'arc', dur: 0.45, lift: 1.0, land: special.call[0] === id ? 'call' : null }));
      } else {
        promises.push(this.animate(entry, to, { kind: 'slide', dur: special.fast ? 0.1 : 0.22 }));
      }
    }
    this.applyTints();
    return Promise.all(promises);
  }

  applyTints() {
    for (const [id, e] of this.tiles) {
      let c = 0xffffff;
      if (this.disabled.has(id)) c = 0x8a8a8a;
      else if (this.highlightKind != null && e.tile.kind === this.highlightKind && e.target && !this.isMyHand(id)) c = 0xbfe4ff;
      e.faceMat.color.setHex(c);
    }
  }

  isMyHand(id) { return this.myHandIds && this.myHandIds.has(id); }

  // ---------- 入力 ----------
  pick(clientX, clientY, ids) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const objs = [];
    for (const id of ids) {
      const e = this.tiles.get(id);
      if (e && e.group.visible) objs.push(...e.group.children);
    }
    const hit = ray.intersectObjects(objs, false)[0];
    return hit ? hit.object.userData.tileId : null;
  }

  // ワールド座標 → 画面座標（UI の位置合わせ用）
  project(v) {
    const p = v.clone().project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
  }

  seatAnchor(seat) {
    return new THREE.Vector3(0, 1.2, HAND_Z - 3.5).applyQuaternion(Q_SEAT[seat]);
  }

  // ---------- 中央の台 ----------
  drawPanel(info) {
    const c = this.panelCanvas;
    const ctx = c.getContext('2d');
    const S = c.width;
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#20292e');
    g.addColorStop(1, '#13181b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // 枠
    ctx.strokeStyle = '#3b4a52';
    ctx.lineWidth = 10;
    ctx.strokeRect(40, 40, S - 80, S - 80);
    // 内側の窓
    ctx.fillStyle = '#0b1114';
    roundRect(ctx, 300, 300, S - 600, S - 600, 26);
    ctx.fill();
    ctx.strokeStyle = '#2d6f78';
    ctx.lineWidth = 4;
    ctx.stroke();
    if (!info) { this.panelTex.needsUpdate = true; return; }
    const font = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e8f3f2';
    ctx.font = `700 70px ${font}`;
    ctx.fillText(info.roundLabel, S / 2, 395);
    ctx.fillStyle = '#7ff0e0';
    ctx.font = `800 170px ${font}`;
    ctx.fillText(String(info.remaining), S / 2, 530);
    ctx.font = `700 54px ${font}`;
    ctx.fillStyle = '#b9d0d2';
    ctx.fillText(`${info.honba}本場  供託${info.sticks}`, S / 2, 655);

    for (let s = 0; s < 4; s++) {
      const seat = info.seats[s];
      ctx.save();
      ctx.translate(S / 2, S / 2);
      ctx.rotate((-s * Math.PI) / 2);
      // 手番の光
      if (info.turn === s) {
        const lg = ctx.createLinearGradient(0, 400, 0, 470);
        lg.addColorStop(0, 'rgba(255,190,80,0)');
        lg.addColorStop(1, 'rgba(255,190,80,0.9)');
        ctx.fillStyle = lg;
        ctx.fillRect(-400, 400, 800, 70);
        ctx.fillStyle = '#ffc35a';
        ctx.fillRect(-400, 458, 800, 12);
      }
      // 風
      ctx.fillStyle = seat.dealer ? '#c9302c' : '#2b3940';
      roundRect(ctx, -330, 292, 96, 96, 14);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `800 70px ${font}`;
      ctx.fillText(WIND_NAMES[seat.wind], -282, 342);
      // 点数
      ctx.fillStyle = '#ffd877';
      ctx.font = `800 92px ${font}`;
      ctx.fillText(String(seat.score), 50, 345);
      // 立直棒
      if (seat.riichi) {
        ctx.fillStyle = '#f4f4f4';
        roundRect(ctx, -170, 236, 340, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#d52d2d';
        ctx.beginPath(); ctx.arc(0, 248, 9, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    this.panelTex.needsUpdate = true;
  }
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
