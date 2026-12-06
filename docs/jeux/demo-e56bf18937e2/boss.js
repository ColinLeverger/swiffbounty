// Act 4: the boss behind the fallen wall, a fictional caricature. Two variants
// as data (VARIANTS): "LE PATRON", a fat cat (level 1), and "LE GROS PROPRIO", a
// land-grab tycoon (level 2). One skinned mesh each (rigid parts on bones, posed
// in code). His weak spots are the luxury objects he wears or carries: a hit
// destroys the object and the spot moves to another one; a destroyed object
// comes back (he has plenty) when it is picked again, except at the phase
// changes (2/3 and 1/3 HP), where he loses one for good. He throws items at the
// player and charges a "super attack" that steals ammo. The order of spots and
// items comes from the run's seeded PRNG.
import * as THREE from 'three';
import { toon, mergeParts, M4, rig } from './toon.js?v=c5ad442da2';
import { sm, lp } from './avatar.js?v=c5ad442da2';

const ZB = 1.6; // where he stops, just behind the wall line
const MAX_ITEMS = 4;

// bones: 0 hips, 1 chest, 2 head, 3/4 left arm, 5/6 right arm, 7/8 left leg, 9/10 right leg (front = -z)
const JOINT = [[0, 4.3, 0], [0, 6, 0], [0, 8.7, 0], [2.4, 7.9, 0], [3.3, 5.9, 0], [-2.4, 7.9, 0], [-3.3, 5.9, 0], [1.05, 4.3, 0], [1.15, 2.2, 0], [-1.05, 4.3, 0], [-1.15, 2.2, 0]];
const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9];
const SKIN = 0xeab08a, GOLD = 0xffc21a, CASH = 0x5fae4e, CASH2 = 0x8fd27a, SHOE = 0x111015, PAPER = 0xf2e6c4, RIBBON = 0xc0182a;
const G = (geo, c, m) => [geo, c, m];

function parts({ SUIT, DARK, SHIRT, TIE, HAIR }) {
  const P = [];
  const box = (w, h, d, c, bone, x, y, z, rx = 0, ry = 0, rz = 0) => P.push([new THREE.BoxGeometry(w, h, d), c, M4(x, y, z, rx, ry, rz), bone]);
  const ball = (sx, sy, sz, c, bone, x, y, z, seg = 12) => P.push([new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), c, M4(x, y, z, 0, 0, 0, sx, sy, sz), bone]);
  const cyl = (r0, r1, h, c, bone, x, y, z, rx = 0, ry = 0, rz = 0) => P.push([new THREE.CylinderGeometry(r0, r1, h, 10), c, M4(x, y, z, rx, ry, rz), bone]);
  // legs and shoes
  for (const [s, th, sh] of [[1, 7, 8], [-1, 9, 10]]) {
    cyl(0.72, 0.62, 2.2, SUIT, th, s * 1.1, 3.25, 0);
    cyl(0.6, 0.55, 1.8, SUIT, sh, s * 1.15, 1.35, 0);
    box(1.2, 0.6, 2.1, SHOE, sh, s * 1.2, 0.3, -0.35);
  }
  // belly, belt, shirt
  ball(2.25, 1.45, 1.45, SUIT, 0, 0, 5.15, -0.05, 16);
  ball(1.05, 1.0, 0.5, SHIRT, 0, 0, 5.4, -1.15);
  box(4.2, 0.42, 2.2, DARK, 0, 0, 4.2, 0);
  box(0.8, 0.5, 0.12, GOLD, 0, 0, 4.2, -1.12);
  // pockets
  for (const s of [-1, 1]) box(1.35, 0.16, 0.18, DARK, 0, s * 1.45, 5.24, -1.24);
  // chest, shoulders, lapels, tie, buttons
  box(4.0, 2.6, 2.0, SUIT, 1, 0, 6.9, 0);
  ball(2.8, 0.9, 1.1, SUIT, 1, 0, 7.9, 0);
  box(1.2, 1.7, 0.14, SHIRT, 1, 0, 7.5, -1.04);
  for (const s of [-1, 1]) { box(0.42, 2.2, 0.14, DARK, 1, s * 0.75, 7.25, -1.1, 0, 0, s * 0.32); box(0.55, 0.28, 0.2, SHIRT, 1, s * 0.3, 8.35, -1.08, 0, 0, s * 0.5); }
  box(0.45, 0.4, 0.2, TIE, 1, 0, 8.15, -1.16);
  box(0.55, 1.9, 0.14, TIE, 1, 0, 7.15, -1.16);
  box(0.4, 0.4, 0.14, TIE, 1, 0, 6.2, -1.16, 0, 0, Math.PI / 4);
  for (const y of [6.7, 6.1]) cyl(0.13, 0.13, 0.1, GOLD, 1, 0.75, y, -1.1, Math.PI / 2);
  // head: big jowly face, slicked hair, eyes, nose
  ball(1.25, 1.3, 1.2, SKIN, 2, 0, 9.55, -0.1, 14);
  ball(1.3, 0.75, 1.1, SKIN, 2, 0, 8.95, -0.25);
  ball(1.27, 0.7, 1.2, HAIR, 2, 0, 10.25, 0.15);
  box(1.6, 0.3, 0.2, HAIR, 2, 0, 10.6, -0.7, -0.3);
  for (const s of [-1, 1]) box(0.3, 0.16, 0.08, 0x101018, 2, s * 0.48, 9.72, -1.2);
  ball(0.28, 0.3, 0.34, 0xd98d6b, 2, 0, 9.35, -1.32);
  box(1.0, 0.12, 0.12, 0x6e1b1b, 2, 0, 8.85, -1.15);
  for (const s of [-1, 1]) ball(0.22, 0.38, 0.22, SKIN, 2, s * 1.25, 9.5, -0.05);
  // arms: sleeve, cuff, hand, rings, a gold watch on the left wrist
  for (const [s, ua, fa] of [[1, 3, 4], [-1, 5, 6]]) {
    cyl(0.62, 0.55, 2.2, SUIT, ua, s * 2.85, 6.9, 0, 0, 0, s * 0.42);
    cyl(0.52, 0.48, 1.9, SUIT, fa, s * 3.35, 4.9, -0.1);
    cyl(0.5, 0.5, 0.25, SHIRT, fa, s * 3.35, 3.95, -0.1);
    ball(0.6, 0.62, 0.55, SKIN, fa, s * 3.35, 3.4, -0.2);
    box(0.5, 0.18, 0.4, GOLD, fa, s * 3.35, 3.15, -0.62);
    if (s > 0) cyl(0.56, 0.56, 0.28, GOLD, fa, s * 3.35, 4.15, -0.1);
  }
  return P;
}

// LE PATRON's objects (the weak spots), each [bone, parts in boss space]; drawn as
// separate meshes on the bones so a hit can make one disappear
function patronObjects() {
  const sack = (s) => [0, [
    G(new THREE.SphereGeometry(1, 12, 9), 0xc9b48a, M4(s * 2.0, 4.55, -1.15, 0, 0, 0, 0.8, 0.85, 0.65)),
    G(new THREE.CylinderGeometry(0.22, 0.4, 0.45, 8), 0xc9b48a, M4(s * 2.0, 5.5, -1.15)),
    G(new THREE.TorusGeometry(0.26, 0.07, 5, 10), GOLD, M4(s * 2.0, 5.35, -1.15, Math.PI / 2)),
    G(new THREE.BoxGeometry(0.5, 0.7, 0.08), CASH, M4(s * 2.0, 4.6, -1.8)),
    G(new THREE.BoxGeometry(0.12, 0.95, 0.1), CASH2, M4(s * 2.0, 4.6, -1.82)),
    ...[-1, 1].map((k) => G(new THREE.BoxGeometry(0.36, 0.7, 0.04), k > 0 ? CASH : CASH2, M4(s * 2.0 + k * 0.18, 5.85, -1.12, 0, 0, k * 0.3))),
  ]];
  return [
    [1, [ // gold chain with a big medallion
      G(new THREE.TorusGeometry(1.05, 0.13, 5, 18, Math.PI), GOLD, M4(0, 8.05, -1.12, 0, 0, Math.PI)),
      G(new THREE.CylinderGeometry(0.55, 0.55, 0.16, 16), GOLD, M4(0, 6.85, -1.25, Math.PI / 2)),
      G(new THREE.CylinderGeometry(0.36, 0.36, 0.18, 16), 0xfff1a8, M4(0, 6.85, -1.3, Math.PI / 2)),
    ]],
    sack(-1), sack(1),
    [2, [ // gold shades
      G(new THREE.BoxGeometry(2.0, 0.34, 0.12), GOLD, M4(0, 9.75, -1.2)),
      ...[-1, 1].map((k) => G(new THREE.BoxGeometry(0.72, 0.44, 0.1), 0x101018, M4(k * 0.48, 9.72, -1.28))),
    ]],
    [2, [ // cigar
      G(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 8), 0x5a3418, M4(0.5, 8.78, -1.85, -Math.PI / 2 + 0.25, 0, 0.2)),
      G(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 8), GOLD, M4(0.43, 8.85, -1.55, -Math.PI / 2 + 0.25, 0, 0.2)),
      G(new THREE.CylinderGeometry(0.165, 0.165, 0.16, 8), 0xff6a10, M4(0.66, 8.6, -2.55, -Math.PI / 2 + 0.25, 0, 0.2)),
    ]],
  ];
}
// LE GROS PROPRIO's objects: a gold pocket watch, two bundles of title deeds, a big hat, a gold pipe
function proprioObjects() {
  const deeds = (s) => [0, [
    ...[[-0.3, 0], [0.3, 0.05], [0, 0.4]].map(([dx, dy]) => G(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 10), PAPER, M4(s * 2.0 + dx, 4.7 + dy, -1.3, 0, 0, Math.PI / 2 + 0.2 * s))),
    G(new THREE.TorusGeometry(0.62, 0.08, 5, 14), RIBBON, M4(s * 2.0, 4.85, -1.3, 0, Math.PI / 2, 0, 1, 1.15, 1)),
    G(new THREE.BoxGeometry(0.32, 0.32, 0.1), RIBBON, M4(s * 2.0, 4.55, -1.85, 0, 0, Math.PI / 4)),
  ]];
  return [
    [1, [ // gold pocket watch on its chain
      G(new THREE.TorusGeometry(0.75, 0.07, 4, 14, Math.PI), GOLD, M4(0.15, 6.75, -1.15, 0, 0, Math.PI)),
      G(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 18), GOLD, M4(0.9, 6.4, -1.3, Math.PI / 2)),
      G(new THREE.CylinderGeometry(0.46, 0.46, 0.2, 18), 0xfdf6e0, M4(0.9, 6.4, -1.34, Math.PI / 2)),
      G(new THREE.BoxGeometry(0.06, 0.36, 0.05), 0x111111, M4(0.9, 6.5, -1.46)),
    ]],
    deeds(-1), deeds(1),
    [2, [ // wide-brimmed hat with a gold band
      G(new THREE.CylinderGeometry(2.05, 2.1, 0.14, 18), 0x6a4422, M4(0, 10.55, -0.1)),
      G(new THREE.CylinderGeometry(1.0, 1.2, 1.15, 14), 0x6a4422, M4(0, 11.15, -0.1)),
      G(new THREE.CylinderGeometry(1.22, 1.22, 0.24, 14), GOLD, M4(0, 10.75, -0.1)),
    ]],
    [2, [ // gold pipe
      G(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), 0x3a2616, M4(0.45, 8.8, -1.7, -Math.PI / 2 + 0.3, 0, 0.15)),
      G(new THREE.CylinderGeometry(0.3, 0.22, 0.55, 10), GOLD, M4(0.62, 8.85, -2.3)),
      G(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 10), 0xff6a10, M4(0.62, 9.12, -2.3)),
    ]],
  ];
}

// luxury items he throws, low-poly, ~1 unit
const ITEM = {
  watch: () => mergeParts([[new THREE.TorusGeometry(0.42, 0.12, 6, 16), GOLD], [new THREE.CylinderGeometry(0.36, 0.36, 0.1, 16), 0xfdf6e0, M4(0, 0, 0, Math.PI / 2)], [new THREE.BoxGeometry(0.3, 0.9, 0.08), 0x2a2030, M4(0, 0.75, 0)], [new THREE.BoxGeometry(0.3, 0.9, 0.08), 0x2a2030, M4(0, -0.75, 0)], [new THREE.BoxGeometry(0.04, 0.26, 0.04), 0x111111, M4(0, 0.1, -0.07)]]),
  bar: () => mergeParts([[new THREE.CylinderGeometry(0.55, 0.78, 0.42, 4, 1), GOLD, M4(0, 0, 0, 0, Math.PI / 4, 0, 1.5, 1, 0.75)]]),
  champagne: () => mergeParts([[new THREE.CylinderGeometry(0.28, 0.28, 0.95, 10), 0x1d5a2a], [new THREE.CylinderGeometry(0.1, 0.27, 0.35, 10), 0x1d5a2a, M4(0, 0.64, 0)], [new THREE.CylinderGeometry(0.11, 0.11, 0.3, 8), GOLD, M4(0, 0.92, 0)], [new THREE.BoxGeometry(0.58, 0.4, 0.05), 0xfdf6e0, M4(0, 0, -0.27)]]),
  handbag: () => mergeParts([[new THREE.BoxGeometry(1.0, 0.75, 0.45), 0xd8237a], [new THREE.TorusGeometry(0.32, 0.06, 5, 12, Math.PI), GOLD, M4(0, 0.38, 0)], [new THREE.BoxGeometry(0.3, 0.14, 0.06), GOLD, M4(0, 0.1, -0.25)]]),
  cash: () => mergeParts([[new THREE.BoxGeometry(1.1, 0.42, 0.55), CASH], [new THREE.BoxGeometry(0.22, 0.46, 0.6), 0xf2e6c4], [new THREE.BoxGeometry(1.12, 0.06, 0.57), CASH2, M4(0, 0.16, 0)]]),
  deed: () => mergeParts([[new THREE.CylinderGeometry(0.26, 0.26, 1.2, 10), PAPER, M4(0, 0, 0, 0, 0, Math.PI / 2)], [new THREE.CylinderGeometry(0.28, 0.28, 0.12, 10), RIBBON, M4(0, 0, 0, 0, 0, Math.PI / 2)], [new THREE.BoxGeometry(0.2, 0.2, 0.08), RIBBON, M4(0, -0.3, -0.24, 0, 0, Math.PI / 4)]]),
  key: () => mergeParts([[new THREE.BoxGeometry(0.55, 0.7, 0.22), 0x2f8a3a], [new THREE.BoxGeometry(0.16, 0.8, 0.07), GOLD, M4(0, -0.72, 0)], [new THREE.BoxGeometry(0.2, 0.1, 0.07), GOLD, M4(0.12, -0.95, 0)], [new THREE.TorusGeometry(0.26, 0.06, 5, 12), GOLD, M4(0, 0.55, 0)]]),
  can: () => mergeParts([[new THREE.CylinderGeometry(0.45, 0.5, 0.75, 12), GOLD], [new THREE.CylinderGeometry(0.06, 0.1, 0.95, 6), GOLD, M4(0.6, 0.15, 0, 0, 0, -0.9)], [new THREE.CylinderGeometry(0.16, 0.08, 0.14, 8), 0xffe27a, M4(1.0, 0.45, 0, 0, 0, -0.9)], [new THREE.TorusGeometry(0.3, 0.05, 5, 12, Math.PI), GOLD, M4(-0.2, 0.45, 0, 0, 0, 0.6)]]),
};

// The boss variants, as data (in the spirit of theme.js): looks, weak spots, thrown
// items, which objects he loses for good at each phase, the super attack's name.
// Both are fictional caricatures. Spots: [x, y] relative to the boss (x) and the ground (y).
export const VARIANTS = {
  patron: { // level 1: a fat cat
    name: 'LE PATRON', word: 'PATRON',
    colors: { SUIT: 0x3b3552, DARK: 0x1d1a2a, SHIRT: 0xf4f1ea, TIE: 0xd31432, HAIR: 0x1f1710 },
    spots: [[0, 7.2], [-2.0, 4.7], [2.0, 4.7], [0, 9.75], [0.55, 8.7]],
    names: ['CHAÎNE EN OR', 'SAC DE BILLETS', 'SAC DE BILLETS', 'LUNETTES EN OR', 'CIGARE'],
    lost: ['SA CHAÎNE EN OR', 'UN SAC DE BILLETS', 'UN SAC DE BILLETS', 'SES LUNETTES EN OR', 'SON CIGARE'],
    bits: [[0xffc21a, 0xffe27a], [0x5fae4e, 0x8fd27a], [0x5fae4e, 0x8fd27a], [0xffc21a, 0x101018], [0x5a3418, 0xff6a10]],
    objects: patronObjects, items: ['watch', 'bar', 'champagne', 'handbag', 'cash'],
    phaseLoss: [0, 3], // the gold chain, then the gold shades
    superName: 'SUPER ATTAQUE', steal: 'IL T’ASPIRE',
  },
  proprio: { // level 2: a land-grab tycoon who buys up every field around
    name: 'LE GROS PROPRIO', word: 'PROPRIO',
    colors: { SUIT: 0x6b4a2a, DARK: 0x3a2616, SHIRT: 0xf4f1ea, TIE: 0x2f7a3a, HAIR: 0xb8b2a8 },
    spots: [[0.9, 6.4], [-2.0, 4.8], [2.0, 4.8], [0, 10.9], [0.6, 8.9]],
    names: ['MONTRE EN OR', 'TITRES DE PROPRIÉTÉ', 'TITRES DE PROPRIÉTÉ', 'GRAND CHAPEAU', 'PIPE EN OR'],
    lost: ['SA MONTRE EN OR', 'SES TITRES', 'SES TITRES', 'SON GRAND CHAPEAU', 'SA PIPE EN OR'],
    bits: [[0xffc21a, 0xfdf6e0], [PAPER, RIBBON], [PAPER, RIBBON], [0x6a4422, 0xffc21a], [0xffc21a, 0x3a2616]],
    objects: proprioObjects, items: ['deed', 'key', 'can', 'bar', 'cash'],
    phaseLoss: [3, 0], // the hat, then the gold watch
    superName: 'EXPROPRIATION', steal: 'IL T’EXPROPRIE',
  },
};

export class Boss {
  constructor(scene) {
    this.scene = scene; this.built = {};
    this.mat = toon({ vertexColors: true, emissive: 0x000000 }, { rim: 0.7 });
    this.items = Array.from({ length: MAX_ITEMS }, () => ({ on: false, u: 0, k: 0, dur: 3.5, from: new THREE.Vector3(), to: new THREE.Vector3(), ph: 0, pos: new THREE.Vector3() }));
    this.pts = []; // live item positions, for picking
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3();
    // HP bar over his head, in world space: a dark frame and a fill (2 draws)
    const bm = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
    this.bar = new THREE.Group(); this.bar.visible = false; this.bar.renderOrder = 30; scene.add(this.bar);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.75), bm(0x0b0a14)); back.renderOrder = 30; this.bar.add(back);
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.45).translate(-3, 0, 0), bm(0xffc21a)); this.fill.position.x = 3; this.fill.renderOrder = 31; this.bar.add(this.fill);
    this.on = false;
    this.setVariant('patron');
  }

  // level skin: builds the variant's mesh, objects and item meshes once, shows only that one
  setVariant(id) {
    const V = VARIANTS[id] || VARIANTS.patron;
    for (const b of Object.values(this.built)) { b.mesh.visible = false; for (const m of b.itemMeshes) m.visible = false; }
    if (!this.built[id]) {
      const b = rig(parts(V.colors), JOINT, PARENT, this.mat)();
      b.mesh.visible = false; this.scene.add(b.mesh);
      const om = toon({ vertexColors: true }, { rim: 0.9 });
      // his objects, each a child of its bone (positions made bone-relative)
      b.objs = V.objects().map(([bone, ps]) => {
        const j = JOINT[bone], m = new THREE.Mesh(mergeParts(ps), om);
        m.geometry.translate(-j[0], -j[1], -j[2]); b.bones[bone].add(m); return m;
      });
      const im = toon({ vertexColors: true }, { rim: 0.8 });
      b.itemMeshes = V.items.map((k) => { const m = new THREE.InstancedMesh(ITEM[k](), im, MAX_ITEMS); m.frustumCulled = false; m.count = 0; m.visible = false; this.scene.add(m); return m; });
      this.built[id] = b;
    }
    const b = this.built[id];
    this.V = V; this.mesh = b.mesh; this.bones = b.bones; this.rest = b.rest; this.objs = b.objs; this.itemMeshes = b.itemMeshes;
    this.gone = V.spots.map(() => -1); this.back = V.spots.map(() => -9); this.lost = V.spots.map(() => false);
    this.mesh.visible = this.on;
  }

  // rSpot, rItem: two streams of the run's PRNG, so the spot order and the
  // item sequence do not depend on each other (or on how the player plays).
  // B: the boss rules (hp, item timings, charge timings, phases)
  start(T, rSpot, rItem, B) {
    this.on = true; this.t0 = T; this.hp = this.max = B.hp; this.B = B; this.rSpot = rSpot; this.rItem = rItem;
    this.log = []; this.nid = 0; this.t = [0, 1]; this.gone.fill(-1); this.back.fill(-9); this.lost.fill(false); this.phase = 0;
    this.newSpot(0); this.newSpot(1);
    this.thr = 3.2; this.next = B.chargeFirst; this.suck = -1; this.side = 1; this.anim = -9; this.flash = -9; this.endT = -1;
    this.recoilT = -9; this.recoilK = 0; this.staggerT = -9;
    for (const it of this.items) it.on = false;
    this.mesh.visible = true;
  }
  hide() { this.on = false; this.mesh.visible = false; this.bar.visible = false; this.endT = -1; for (const m of this.itemMeshes) m.visible = false; for (const it of this.items) it.on = false; }

  newSpot(i) {
    let k;
    do k = (this.rSpot() * this.V.spots.length) | 0; while (k === this.t[0] || k === this.t[1] || this.lost[k]);
    this.t[i] = k; this.log.push('spot' + k);
    if (this.gone[k] >= 0) { this.gone[k] = -1; this.back[k] = this.now ?? 0; } // he puts a new one on
  }
  // weak spot i was hit at T: its object breaks, the spot moves on; returns the object id
  smash(i, T) { const k = this.t[i]; this.gone[k] = T; this.now = T; this.newSpot(i); return k; }
  // a hit for dmg at T: he flinches, recoil proportional to the damage
  hit(dmg, T) { this.flash = T; this.recoilT = T; this.recoilK = Math.min(1, dmg / 18); }
  // the next phase threshold crossed? (HP share in B.phases) -> he loses one object for good, or -1
  nextPhase(T) {
    if (this.phase >= this.B.phases.length || this.hp > this.max * this.B.phases[this.phase]) return -1;
    const k = this.V.phaseLoss[this.phase++];
    this.lost[k] = true; this.gone[k] = T; this.now = T; this.staggerT = T;
    for (let i = 0; i < 2; i++) if (this.t[i] === k) this.newSpot(i);
    return k;
  }
  x(T) { return this.endT < 0 ? Math.sin(Math.max(0, T - this.t0 - 6) * 0.55) * 2.3 : this.endX; }
  z(T) { return lp(18, ZB, sm(1.2, 5.2, T - this.t0)); }
  walking(T) { return 1 - sm(4.8, 5.3, T - this.t0); }
  spot(i, T, out) { const s = this.V.spots[this.t[i]]; return out.set(this.x(T) + s[0], s[1], this.z(T) - 1.6); }
  // weak spot under the impact point (wall plane) -> [i, distance to its centre], or null
  spotAt(px, py, T) { for (let i = 0; i < 2; i++) { const s = this.V.spots[this.t[i]], d = Math.hypot(this.x(T) + s[0] - px, s[1] - py); if (d < 1.25) return [i, d]; } return null; }
  bodyAt(px, py, T) { return Math.abs(px - this.x(T)) < 3 && py < 11; }

  // per frame while the boss fights. ev(type, data): 'throw', 'land', 'charge', 'steal'
  tick(dt, T, target, ev) {
    const B = this.B, late = this.hp < this.max / 2 ? 1 : 0;
    this.thr -= dt;
    if (this.thr <= 0 && this.suck < 0) {
      const it = this.items.find((o) => !o.on);
      if (it) {
        const r = this.rItem;
        this.side = -this.side; this.anim = T;
        it.on = true; it.id = ++this.nid; it.u = 0; it.k = (r() * 5) | 0; it.dur = B.itemDur[late]; it.ph = r() * 6;
        it.from.set(this.x(T) + this.side * 3.4, 9.6, this.z(T) - 1.2);
        it.to.set(target.x - 1 + r() * 2.2, 2.2 + r() * 1.4, target.z + 0.6);
        this.log.push('item' + it.k);
        ev('throw', it);
      }
      this.thr = B.throwGap[late] + this.rItem() * 0.8;
    }
    for (const it of this.items) if (it.on) { it.u += dt / it.dur; if (it.u >= 1) { it.on = false; ev('land', it); } }
    if (this.suck < 0) { this.next -= dt; if (this.next <= 0) { this.suck = 0; ev('charge'); } }
    else { this.suck += dt; if (this.suck >= 6) { this.suck = -1; this.next = B.chargeEvery; ev('steal'); } }
  }
  // a weak-spot hit during the charge cancels it
  cancel() { if (this.suck < 0) return false; this.suck = -1; this.next = this.B.chargeEvery - 2; return true; }

  itemPos(it, out) {
    const u = it.u;
    out.lerpVectors(it.from, it.to, u);
    out.y += Math.sin(u * Math.PI) * 4.5;
    return out;
  }
  // live items -> this.pts (positions), returns the count; also keeps the item order in this.live
  livePoints() {
    let n = 0; this.live = this.live || [];
    for (const it of this.items) if (it.on) { this.itemPos(it, it.pos); this.pts[n] = it.pos; this.live[n++] = it; }
    return n;
  }

  // the fight is over at T: he stops where he stands
  end(T) { this.endX = this.x(T); this.endT = T; }

  // per frame visuals. end: time since the fight ended (-1 = fighting); love: mode amour.
  // Ending, grenade: his objects are gone (his fortune blew up), he turns and runs off.
  // Ending, amour: hands on his heart, a happy hop, then he turns and strolls away.
  draw(T, end, love, blob) {
    if (!this.on) { this.bar.visible = false; return; }
    const a = T - this.t0, b = this.bones, r = this.rest;
    let walk = this.walking(T), x = this.x(T), z = this.z(T), y = Math.abs(Math.sin(a * 5)) * 0.25 * walk, turn = 0, run = 0;
    // recoil on a hit (a short shove back, proportional to the damage), stagger on a phase change
    const er = T - this.recoilT, rec = er < 0.45 ? Math.sin(Math.min(1, er / 0.06) * Math.PI / 2) * (1 - sm(0.06, 0.45, er)) * (0.35 + 0.65 * this.recoilK) : 0;
    const es = T - this.staggerT, stg = es < 1.3 ? Math.sin(Math.min(1, es / 0.12) * Math.PI / 2) * (1 - sm(0.12, 1.3, es)) : 0;
    if (end < 0) z += rec * 0.9 + stg * 2.2;
    if (end >= 0) {
      turn = sm(love ? 2.2 : 0.9, love ? 2.8 : 1.4, end) * Math.PI;
      const go = Math.max(0, end - (love ? 2.6 : 1.2));
      z += go * (love ? 3.5 : 9) + (love ? 0 : go * go);
      walk = go > 0 ? 1 : 0; run = love ? 0 : walk;
      y = love ? Math.abs(Math.sin(end * 6)) * 0.45 : y;
    }
    this.mesh.visible = z < 60;
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(0, turn, stg * 0.18 * Math.sin(es * 9));
    // his objects: destroyed ones are gone, a new one pops in; lost ones never come back;
    // all gone once his fortune blew up
    for (let k = 0; k < this.objs.length; k++) {
      const o = this.objs[k], on = this.gone[k] < 0 && !(end >= 0 && !love);
      o.visible = on;
      if (on) { const p = Math.min(1, (T - this.back[k]) / 0.35); o.scale.setScalar(Math.max(0.01, p < 1 ? p * (1.3 - 0.3 * p) : 1)); }
    }
    const sp = run ? 9 : 5;
    for (const o of b) o.rotation.set(0, 0, 0);
    b[0].position.y = r[0].y;
    for (const [s, th, sh, off] of [[1, 7, 8, 0], [-1, 9, 10, Math.PI]]) {
      const sw = Math.sin(a * sp + off) * walk * (run ? 1.4 : 1);
      b[th].rotation.x = -sw * 0.5; b[sh].rotation.x = Math.max(0, sw) * 0.6;
    }
    b[1].rotation.z = Math.sin(a * 2.2) * 0.04 * (1 - walk); b[1].rotation.x = -0.08 + run * 0.25 - (rec * 0.4 + stg * 0.5) * (end < 0 ? 1 : 0);
    b[2].rotation.x = Math.sin(a * 1.7) * 0.06 - rec * 0.35; b[2].rotation.y = Math.sin(a * 0.9) * 0.15;
    // arms: idle swing, the throwing arm up, both up while charging, flung out on a stagger; at the end:
    // amour = hands to the heart, grenade = hands up as he runs off
    const charge = this.suck >= 0 && end < 0 ? sm(0, 0.5, this.suck) : 0;
    for (const [s, ua, fa] of [[1, 3, 4], [-1, 5, 6]]) {
      let rz = s * 0.05 + Math.sin(a * 5 + (s > 0 ? Math.PI : 0)) * 0.05 * walk, rx = Math.sin(a * 5 + (s > 0 ? Math.PI : 0)) * 0.4 * walk, fx = -0.25;
      if (s === this.side && end < 0) { const th = sm(0, 0.15, T - this.anim) * (1 - sm(0.35, 0.8, T - this.anim)); rz += s * 1.9 * th; rx += 0.9 * th; fx -= 0.6 * th; }
      if (charge) { rz = lp(rz, s * 2.5, charge); rx = lp(rx, 0.3, charge); fx = lp(fx, -0.5 + Math.sin(T * 14) * 0.15, charge); }
      if (stg && end < 0) { rz = lp(rz, s * 1.4, stg); rx = lp(rx, -0.6, stg); }
      if (end >= 0 && love) { const l = sm(0.2, 0.9, end) * (1 - sm(2.4, 3, end)); rz = lp(rz, -s * 0.35, l); rx = lp(rx, 1.1, l); fx = lp(fx, -1.4, l); }
      if (end >= 0 && !love) { const l = sm(0.1, 0.5, end); rz = lp(rz, s * 2.6, l); fx = lp(fx, -0.4 + Math.sin(T * 16 + s) * 0.3, l); }
      b[ua].rotation.set(rx, 0, rz); b[fa].rotation.x = fx;
    }
    const hit = Math.max(0, 1 - (T - this.flash) * 4);
    const glow = charge ? 0.25 + 0.25 * Math.sin(T * 18) * charge : 0;
    this.mat.emissive.setRGB(hit * (love ? 0.9 : 1) + glow * 0.6, hit * (love ? 0.2 : 0.35), hit * (love ? 0.5 : 0.05) + glow);
    if (this.mesh.visible) blob.add(x, z, 7);
    // HP bar over his head while he fights; it shakes on a hit
    const k = Math.max(0, this.hp / this.max);
    this.bar.visible = end < 0 && this.walking(T) < 1;
    this.bar.position.set(x + Math.sin(T * 70) * 0.12 * hit, 12.4, z - 1.6);
    this.fill.scale.x = Math.max(0.001, k);
    this.fill.material.color.setRGB(hit > 0 ? 3 : lp(1.6, 1.0, k), hit > 0 ? 3 : lp(0.12, 0.76, k), hit > 0 ? 3 : 0.05);
  }

  drawItems(T) {
    const n = [0, 0, 0, 0, 0];
    for (const it of this.items) {
      if (!it.on) continue;
      this.itemPos(it, it.pos);
      const m = this.itemMeshes[it.k], t = T * 5 + it.ph;
      this._m.compose(it.pos, this._q.setFromEuler(this._e.set(t, t * 0.7, t * 0.4)), this._s.setScalar(1.7));
      m.setMatrixAt(n[it.k]++, this._m);
    }
    this.itemMeshes.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; });
  }
}
