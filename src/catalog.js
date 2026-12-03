// Equipment catalog. Every entry builds a THREE.Group in its own local frame:
//   floor:   origin on the mat surface, footprint centered on the origin.
//   ceiling: origin at the bottom of the joists (y = 0), hangs down (negative y).
//   wall:    origin on the back stud wall face (z = 0) at mat height; extends toward +z.
// All sizes are in feet. `ctx` is the room context from room.js (H, drop, matTop, wallTop, ...).
//
// To add equipment: add an entry here. Required: name, icon, mount, build(p, ctx).
// Optional: params(ctx), footprint(p) {w,d}, height(p) (top above mats), lowest(p) (ceiling items),
// zone(p, ctx) {w,d} swing clearance, snapJoist, scale (ignored for conflicts).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { IN, rng } from './units.js';
import { GEAR } from './gear.js';

const matCache = new Map();
const cm = (color, o = {}) => {
  const k = color + JSON.stringify(o);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }));
  return matCache.get(k);
};
const MAT = {
  wood: cm('#d6ab72', { roughness: 0.7 }),
  woodDark: cm('#a8773f', { roughness: 0.55 }),
  plywood: cm('#e2c99d', { roughness: 0.85 }),
  steel: cm('#c4c8ce', { metalness: 0.85, roughness: 0.3 }),
  black: cm('#242529', { roughness: 0.5 }),
  strap: cm('#1c1d21', { roughness: 0.9 }),
  rope: cm('#d8c398', { roughness: 1 }),
  chain: cm('#9ca2a8', { metalness: 0.9, roughness: 0.35 }),
  suede: cm('#c7a175', { roughness: 1 }),
  white: cm('#f2f2f0', { roughness: 0.7 }),
};

const mesh = (geo, material) => {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};
const box = (w, h, d, material) => mesh(new THREE.BoxGeometry(w, h, d), material);
const rbox = (w, h, d, r, material) =>
  mesh(new RoundedBoxGeometry(w, h, d, 3, Math.max(0.001, Math.min(r, w / 2, h / 2, d / 2) - 0.001)), material);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
function rod(a, b, r, material, seg = 10) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = mesh(new THREE.CylinderGeometry(r, r, len, seg), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  return m;
}
function eyeBolt(x, z) {
  const g = new THREE.Group();
  const plate = box(0.11, 0.03, 0.28, MAT.steel);
  plate.position.y = -0.015;
  const ring = mesh(new THREE.TorusGeometry(0.06, 0.016, 8, 18), MAT.steel);
  ring.position.y = -0.1;
  g.add(plate, ring);
  g.position.set(x, 0, z);
  return g;
}

const range = (label, min, max, def, step = IN) => ({ type: 'range', label, min, max, default: def, step });
const color = (label, def) => ({ type: 'color', label, default: def });
const select = (label, options, def) => ({ type: 'select', label, options, default: def });
const swingLen = (p, ctx) => Math.max(0.5, ctx.drop - p.hang);
const arc = (len, deg) => 2 * len * Math.sin(THREE.MathUtils.degToRad(deg));

export const GROUPS = [
  { id: 'mine', label: 'My gear (bought)' },
  { id: 'floor', label: 'On the mats' },
  { id: 'ceiling', label: 'Hang from the joists' },
  { id: 'wall', label: 'On the back wall' },
  { id: 'scale', label: 'Scale figures' },
];

export const CATALOG = {
  ...GEAR,
  // ======================= FLOOR =========================================
  crashPad: {
    name: 'Crash pad',
    icon: '🟦',
    group: 'floor',
    mount: 'floor',
    params: () => ({
      w: range('Length', 3, 8, 4, 0.5),
      d: range('Width', 3, 8, 6, 0.5),
      h: range('Thickness', 0.5, 2, 1, IN),
      color: color('Color', '#2f6fd6'),
    }),
    footprint: (p) => ({ w: p.w, d: p.d }),
    height: (p) => p.h,
    build(p) {
      const g = new THREE.Group();
      const pad = rbox(p.w, p.h, p.d, 0.14, cm(p.color, { roughness: 0.55 }));
      pad.position.y = p.h / 2;
      const zip = box(p.w + 0.01, 0.025, p.d + 0.01, MAT.black);
      zip.position.y = p.h * 0.5;
      zip.scale.set(1, 1, 1);
      g.add(pad, zip);
      return g;
    },
  },

  wedge: {
    name: 'Incline wedge',
    icon: '📐',
    group: 'floor',
    mount: 'floor',
    params: () => ({
      len: range('Length', 3, 6, 4, 0.5),
      wid: range('Width', 1.5, 4, 2, 0.5),
      h: range('Tall end', 0.5, 2, 14 * IN, IN),
      color: color('Color', '#f2a33a'),
    }),
    footprint: (p) => ({ w: p.len, d: p.wid }),
    height: (p) => p.h,
    build(p) {
      const s = new THREE.Shape();
      s.moveTo(-p.len / 2, 0);
      s.lineTo(p.len / 2, 0);
      s.lineTo(-p.len / 2, p.h);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: p.wid - 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
      geo.translate(0, 0.04, -(p.wid - 0.08) / 2);
      const g = new THREE.Group();
      const m = mesh(geo, cm(p.color, { roughness: 0.55 }));
      m.scale.set(1 - 0.08 / p.len, 1 - 0.08 / p.h, 1);
      g.add(m);
      return g;
    },
  },

  pikler: {
    name: 'Pikler triangle',
    icon: '🔺',
    group: 'floor',
    mount: 'floor',
    params: () => ({ height: range('Height', 2, 3.5, 2.75, IN) }),
    footprint: (p) => ({ w: p.height * 1.1 + 0.2, d: 2.6 }),
    height: (p) => p.height,
    build(p) {
      const g = new THREE.Group();
      const b = p.height * 0.55, half = 1.2;
      for (const s of [-1, 1]) {
        const foot = V(s * b, 0.04, 0), top = V(s * 0.06, p.height, 0);
        for (const z of [-half, half]) g.add(rod(V(foot.x, foot.y, z), V(top.x, top.y, z), 0.065, MAT.wood, 6));
        const slant = foot.distanceTo(top);
        const n = Math.max(3, Math.round(slant / 0.62));
        for (let i = 1; i <= n; i++) {
          const q = foot.clone().lerp(top, i / (n + 0.6));
          g.add(rod(V(q.x, q.y, -half - 0.06), V(q.x, q.y, half + 0.06), 0.05, MAT.woodDark, 12));
        }
      }
      return g;
    },
  },

  beam: {
    name: 'Balance beam',
    icon: '➖',
    group: 'floor',
    mount: 'floor',
    params: () => ({ length: range('Length', 4, 10, 8, 0.5), height: range('Beam top', 0.4, 2, 0.5, IN) }),
    footprint: (p) => ({ w: p.length, d: 1.6 }),
    height: (p) => p.height,
    build(p) {
      const g = new THREE.Group();
      const bh = 4 * IN;
      const beam = rbox(p.length, bh, 4 * IN, 0.03, MAT.suede);
      beam.position.y = p.height - bh / 2;
      g.add(beam);
      for (const s of [-1, 1]) {
        const x = s * (p.length / 2 - 0.7);
        const foot = rbox(0.3, 0.12, 1.6, 0.03, MAT.black);
        foot.position.set(x, 0.06, 0);
        const postH = Math.max(0.02, p.height - bh - 0.12);
        const post = box(0.16, postH, 0.16, MAT.steel);
        post.position.set(x, 0.12 + postH / 2, 0);
        g.add(foot, post);
      }
      return g;
    },
  },

  trampoline: {
    name: 'Mini trampoline',
    icon: '🔵',
    group: 'floor',
    mount: 'floor',
    params: () => ({ dia: range('Diameter', 3, 4.5, 40 * IN, IN), handle: select('Handle bar', ['yes', 'no'], 'yes'), color: color('Pad color', '#22a06b') }),
    footprint: (p) => ({ w: p.dia + 0.3, d: p.dia + 0.3 }),
    height: () => 0.8,
    build(p) {
      const g = new THREE.Group();
      const R = p.dia / 2, top = 0.75;
      const frame = mesh(new THREE.TorusGeometry(R - 0.05, 0.035, 8, 48), MAT.steel);
      frame.rotation.x = -Math.PI / 2;
      frame.position.y = top - 0.04;
      const bed = mesh(new THREE.CylinderGeometry(R - 0.32, R - 0.32, 0.01, 40), MAT.black);
      bed.position.y = top - 0.06;
      const pad = mesh(new THREE.TorusGeometry(R - 0.17, 0.13, 10, 48), cm(p.color, { roughness: 0.55 }));
      pad.rotation.x = -Math.PI / 2;
      pad.scale.set(1, 1, 0.45);
      pad.position.y = top;
      g.add(frame, bed, pad);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const c = Math.cos(a), s = Math.sin(a);
        g.add(rod(V(c * (R - 0.08), top - 0.05, s * (R - 0.08)), V(c * (R + 0.05), 0.03, s * (R + 0.05)), 0.03, MAT.steel));
      }
      if (p.handle === 'yes') {
        const base = V(-R + 0.05, top - 0.05, 0), up = V(-R - 0.25, 3.1, 0);
        g.add(rod(base, up, 0.04, MAT.steel));
        g.add(rod(V(up.x, up.y, -0.8), V(up.x, up.y, 0.8), 0.04, MAT.steel));
        for (const z of [-1, 1]) g.add(rod(V(up.x, up.y, z * 0.45), V(up.x, up.y, z * 0.8), 0.06, MAT.black));
      }
      return g;
    },
  },

  kipBar: {
    name: 'Kip / pull-up bar',
    icon: '🤸',
    group: 'floor',
    mount: 'floor',
    params: (ctx) => ({ bar: range('Bar height', 3, Math.min(5.5, ctx.drop - 0.5), 4.5, IN), width: range('Bar width', 3, 5, 4, 0.5) }),
    footprint: (p) => ({ w: 5.2, d: p.width + 0.4 }),
    height: (p) => p.bar,
    build(p) {
      const g = new THREE.Group();
      const s = 2 * IN;
      for (const zs of [-1, 1]) {
        const z = (zs * p.width) / 2;
        const leg = box(5, 0.15, s, MAT.steel);
        leg.position.set(0, 0.075, z);
        const post = box(s, p.bar, s, MAT.steel);
        post.position.set(0, p.bar / 2, z);
        g.add(leg, post);
        for (const xs of [-1, 1]) g.add(rod(V(xs * 2.3, 0.12, z), V(0, p.bar * 0.55, z), 0.05, MAT.steel, 6));
      }
      g.add(rod(V(0, p.bar - 0.08, -p.width / 2 - 0.1), V(0, p.bar - 0.08, p.width / 2 + 0.1), 0.06, MAT.chain, 16));
      g.add(rod(V(-2.35, 0.1, -p.width / 2), V(-2.35, 0.1, p.width / 2), 0.05, MAT.steel, 8));
      return g;
    },
  },

  cubby: {
    name: 'Cube storage (3×3)',
    icon: '🧺',
    group: 'floor',
    mount: 'floor',
    params: () => ({ color: color('Bin color', '#e2679f') }),
    footprint: () => ({ w: 3.6, d: 1.3 }),
    height: () => 3.6,
    build(p) {
      const g = new THREE.Group();
      const S = 3.6, D = 1.3, t = 0.06, c = (S - t) / 3;
      for (let i = 0; i <= 3; i++) {
        const v = box(t, S, D, MAT.white);
        v.position.set(-S / 2 + t / 2 + i * c, S / 2, 0);
        const h = box(S, t, D, MAT.white);
        h.position.set(0, t / 2 + i * c, 0);
        g.add(v, h);
      }
      const back = box(S, S, 0.02, MAT.white);
      back.position.set(0, S / 2, -D / 2 + 0.01);
      g.add(back);
      const binM = cm(p.color, { roughness: 0.8 });
      const r = rng(3);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          if (r() < 0.4) continue;
          const bin = rbox(c - 0.12, c - 0.1, D - 0.15, 0.04, binM);
          bin.position.set(-S / 2 + t / 2 + (i + 0.5) * c, t + j * c + (c - 0.1) / 2, 0.05);
          g.add(bin);
        }
      return g;
    },
  },

  // ======================= CEILING =======================================
  rings: {
    name: 'Gymnastics rings',
    icon: '⭕',
    group: 'ceiling',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({ hang: range('Ring height (bottom)', 1.5, ctx.drop - 1, 4.5), spacing: range('Strap spacing', 1.25, 2.5, 1.6) }),
    footprint: (p) => ({ w: 0.9, d: p.spacing + 0.9 }),
    lowest: (p) => p.hang,
    zone: (p, ctx) => ({ w: arc(swingLen(p, ctx), 35) + 1, d: p.spacing + 1.5 }),
    build(p, ctx) {
      const g = new THREE.Group();
      const R = 0.36, t = 0.05;
      const yc = -(ctx.drop - p.hang) + R + t;
      for (const s of [-1, 1]) {
        const z = (s * p.spacing) / 2;
        g.add(eyeBolt(0, z));
        const top = -0.15, bot = yc + R;
        const len = Math.max(0.05, top - bot);
        const strap = box(0.02, len, 0.125, MAT.strap);
        strap.position.set(0, bot + len / 2, z);
        const buckle = box(0.05, 0.14, 0.16, MAT.steel);
        buckle.position.set(0, bot + len * 0.3, z);
        const ring = mesh(new THREE.TorusGeometry(R, t, 12, 40), MAT.woodDark);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(0, yc, z);
        g.add(strap, buckle, ring);
      }
      return g;
    },
  },

  swing: {
    name: 'Board swing',
    icon: '🪑',
    group: 'ceiling',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({ hang: range('Seat height', 1, ctx.drop - 1.5, 1.5), width: range('Seat width', 1.5, 3, 2, 0.25), color: color('Seat color', '#ef4444') }),
    footprint: (p) => ({ w: 0.8, d: p.width + 0.2 }),
    lowest: (p) => p.hang,
    zone: (p, ctx) => ({ w: arc(swingLen(p, ctx), 45) + 1, d: p.width + 1 }),
    build(p, ctx) {
      const g = new THREE.Group();
      const yS = -(ctx.drop - p.hang);
      const seat = rbox(0.7, 0.1, p.width, 0.04, cm(p.color, { roughness: 0.5 }));
      seat.position.y = yS - 0.05;
      g.add(seat);
      for (const s of [-1, 1]) {
        const z = s * (p.width / 2 - 0.12);
        g.add(eyeBolt(0, z));
        g.add(rod(V(0, -0.15, z), V(0, yS, z), 0.022, MAT.chain, 6));
      }
      return g;
    },
  },

  saucer: {
    name: 'Saucer swing',
    icon: '🛸',
    group: 'ceiling',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({ hang: range('Seat height', 1, ctx.drop - 2.5, 1.5), dia: range('Diameter', 2.5, 4, 40 * IN, IN), color: color('Color', '#8b5cf6') }),
    footprint: (p) => ({ w: p.dia, d: p.dia }),
    lowest: (p) => p.hang,
    zone: (p, ctx) => {
      const s = arc(swingLen(p, ctx), 40) + p.dia;
      return { w: s, d: s };
    },
    build(p, ctx) {
      const g = new THREE.Group();
      const R = p.dia / 2;
      const yS = -(ctx.drop - p.hang);
      const junction = Math.min(-0.6, yS + 2.4);
      g.add(eyeBolt(0, 0));
      const swivel = box(0.08, 0.2, 0.08, MAT.steel);
      swivel.position.y = -0.22;
      g.add(swivel);
      g.add(rod(V(0, -0.32, 0), V(0, junction, 0), 0.04, MAT.rope));
      const ring = mesh(new THREE.TorusGeometry(R - 0.1, 0.11, 10, 48), cm(p.color, { roughness: 0.55 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = yS;
      const net = mesh(new THREE.CylinderGeometry(R - 0.12, R - 0.12, 0.02, 40), MAT.black);
      net.position.y = yS - 0.04;
      g.add(ring, net);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        g.add(rod(V(0, junction, 0), V(Math.cos(a) * (R - 0.1), yS + 0.05, Math.sin(a) * (R - 0.1)), 0.025, MAT.rope, 6));
      }
      return g;
    },
  },

  rope: {
    name: 'Climbing rope',
    icon: '🪢',
    group: 'ceiling',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({ hang: range('Rope end height', 0.25, ctx.drop - 2, 0.5) }),
    footprint: () => ({ w: 0.6, d: 0.6 }),
    lowest: (p) => p.hang,
    build(p, ctx) {
      const g = new THREE.Group();
      const yE = -(ctx.drop - p.hang);
      g.add(eyeBolt(0, 0));
      g.add(rod(V(0, -0.15, 0), V(0, yE, 0), 0.0625, MAT.rope));
      for (let y = -1.25; y > yE + 0.3; y -= 1.25) {
        const k = mesh(new THREE.SphereGeometry(0.11, 12, 10), MAT.rope);
        k.scale.y = 0.8;
        k.position.y = y;
        g.add(k);
      }
      return g;
    },
  },

  trapeze: {
    name: 'Trapeze bar',
    icon: '🎪',
    group: 'ceiling',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({ hang: range('Bar height', 2, ctx.drop - 1, 4) }),
    footprint: () => ({ w: 0.6, d: 2.6 }),
    lowest: (p) => p.hang,
    zone: (p, ctx) => ({ w: arc(swingLen(p, ctx), 40) + 1, d: 3.5 }),
    build(p, ctx) {
      const g = new THREE.Group();
      const yB = -(ctx.drop - p.hang);
      g.add(rod(V(0, yB, -1.3), V(0, yB, 1.3), 0.06, MAT.steel, 14));
      for (const s of [-1, 1]) {
        g.add(eyeBolt(0, s));
        g.add(rod(V(0, -0.15, s), V(0, yB, s * 1.2), 0.03, MAT.rope, 6));
        g.add(rod(V(0, yB, s * 0.75), V(0, yB, s * 1.15), 0.08, MAT.black, 14));
      }
      return g;
    },
  },

  monkeyBars: {
    name: 'Ceiling monkey bars',
    icon: '🐒',
    group: 'ceiling',
    mount: 'ceiling',
    params: () => ({ length: range('Length', 4, 12, 8, 1), width: range('Width', 1.25, 2, 1.5, IN), gap: range('Drop below joists', 0, 1.5, 4 * IN, IN) }),
    footprint: (p) => ({ w: p.length, d: p.width + 0.25 }),
    lowest: (p, ctx) => ctx.drop - p.gap - 3.5 * IN,
    build(p) {
      const g = new THREE.Group();
      const rh = 3.5 * IN, rt = 1.5 * IN;
      const yR = -p.gap - rh / 2;
      for (const s of [-1, 1]) {
        const rail = box(p.length, rh, rt, MAT.wood);
        rail.position.set(0, yR, (s * p.width) / 2);
        g.add(rail);
        if (p.gap > 0.02) {
          for (const x of [-p.length / 2 + 0.25, 0, p.length / 2 - 0.25]) {
            const blk = box(0.29, p.gap, rt, MAT.wood);
            blk.position.set(x, -p.gap / 2, (s * p.width) / 2);
            g.add(blk);
          }
        }
      }
      for (let x = -p.length / 2 + 0.5; x <= p.length / 2 - 0.49; x += 1) {
        g.add(rod(V(x, yR, -p.width / 2), V(x, yR, p.width / 2), 0.055, MAT.chain, 12));
      }
      return g;
    },
  },

  // ======================= WALL ==========================================
  climbWall: {
    name: 'Climbing wall panel',
    icon: '🧗',
    group: 'wall',
    mount: 'wall',
    params: (ctx) => ({
      width: range('Width', 2, 16, 8, 1),
      height: range('Height', 3, ctx.wallTop - ctx.matTop, Math.min(7, ctx.wallTop - ctx.matTop)),
      density: range('Holds per sq ft', 0.4, 3, 1.2, 0.1),
      seed: range('Hold layout #', 1, 50, 7, 1),
    }),
    footprint: (p) => ({ w: p.width, d: 0.4 }),
    height: (p) => p.height,
    build(p, ctx) {
      const g = new THREE.Group();
      const base = -ctx.matTop;
      const H = p.height + ctx.matTop;
      const studs = Math.max(2, Math.round(p.width / 1.33) + 1);
      for (let i = 0; i < studs; i++) {
        const s = box(3.5 * IN, H, 1.5 * IN, MAT.wood);
        s.position.set(-p.width / 2 + 1.75 * IN + (i * (p.width - 3.5 * IN)) / (studs - 1), base + H / 2, 0.75 * IN);
        g.add(s);
      }
      const panel = box(p.width, H, 0.75 * IN, MAT.plywood);
      panel.position.set(0, base + H / 2, 1.5 * IN + 0.375 * IN);
      g.add(panel);
      const face = 2.25 * IN;
      const r = rng(p.seed * 977);
      const palette = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#1f2937'];
      const geos = [new THREE.DodecahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 0), new THREE.SphereGeometry(1, 8, 6)];
      const count = Math.round(p.width * p.height * p.density);
      for (let i = 0; i < count; i++) {
        const sx = 0.09 + r() * 0.16, sy = 0.06 + r() * 0.1, sz = 0.05 + r() * 0.05;
        const hold = mesh(geos[(r() * geos.length) | 0], cm(palette[(r() * palette.length) | 0], { roughness: 0.75 }));
        hold.scale.set(sx, sy, sz);
        hold.rotation.z = r() * Math.PI;
        hold.position.set(-p.width / 2 + 0.25 + r() * (p.width - 0.5), 0.3 + r() * (p.height - 0.5), face + sz * 0.5);
        g.add(hold);
      }
      return g;
    },
  },

  wallBars: {
    name: 'Wall bars (Swedish ladder)',
    icon: '🪜',
    group: 'wall',
    mount: 'wall',
    params: (ctx) => ({ height: range('Height', 4, ctx.wallTop - ctx.matTop, Math.min(7.2, ctx.wallTop - ctx.matTop)), width: range('Width', 2, 3.5, 2.67, IN) }),
    footprint: (p) => ({ w: p.width + 0.2, d: 0.45 }),
    height: (p) => p.height,
    build(p) {
      const g = new THREE.Group();
      for (const s of [-1, 1]) {
        const rail = box(0.125, p.height, 0.42, MAT.wood);
        rail.position.set((s * p.width) / 2, p.height / 2, 0.21);
        g.add(rail);
      }
      for (let y = 0.5; y <= p.height - 0.1; y += 0.5) g.add(rod(V(-p.width / 2, y, 0.25), V(p.width / 2, y, 0.25), 0.055, MAT.woodDark, 12));
      return g;
    },
  },

  wallPad: {
    name: 'Wall padding',
    icon: '🛡️',
    group: 'wall',
    mount: 'wall',
    params: () => ({ width: range('Width', 2, 20, 8, 1), height: range('Height', 2, 6, 4, 0.5), color: color('Color', '#2f6fd6') }),
    footprint: (p) => ({ w: p.width, d: 0.2 }),
    height: (p) => p.height,
    build(p) {
      const g = new THREE.Group();
      const m = cm(p.color, { roughness: 0.55 });
      const n = Math.max(1, Math.round(p.width / 2));
      const pw = p.width / n;
      for (let i = 0; i < n; i++) {
        const pad = rbox(pw - 0.02, p.height, 2 * IN, 0.05, m);
        pad.position.set(-p.width / 2 + pw * (i + 0.5), p.height / 2, IN);
        g.add(pad);
      }
      return g;
    },
  },

  // ======================= SCALE FIGURES =================================
  kid: {
    name: 'Kid (for scale)',
    icon: '🧒',
    group: 'scale',
    mount: 'floor',
    scale: true,
    params: () => ({ height: range('Height', 2.5, 5.5, 3.75, IN), color: color('Shirt', '#f59e0b') }),
    footprint: (p) => ({ w: p.height * 0.32, d: p.height * 0.16 }),
    height: (p) => p.height,
    build: (p) => figure(p.height, p.color, true),
  },

  adult: {
    name: 'Grown-up (for scale)',
    icon: '🧍',
    group: 'scale',
    mount: 'floor',
    scale: true,
    params: () => ({ height: range('Height', 5, 6.6, 5.75, IN), color: color('Shirt', '#0ea5e9') }),
    footprint: (p) => ({ w: p.height * 0.28, d: p.height * 0.14 }),
    height: (p) => p.height,
    build: (p) => figure(p.height, p.color, false),
  },
};

// The wooden gym rings that were bought: the rings model, listed under My gear.
CATALOG.woodRings = { ...CATALOG.rings, name: 'Wooden gym rings', group: 'mine' };

function figure(h, shirt, kid) {
  const g = new THREE.Group();
  const skin = cm('#e0b08f', { roughness: 0.7 });
  const pants = cm('#34405a', { roughness: 0.85 });
  const top = cm(shirt, { roughness: 0.8 });
  const hair = cm('#4a3426', { roughness: 0.9 });
  const headR = h * (kid ? 0.088 : 0.066);
  const legLen = h * (kid ? 0.42 : 0.47);
  const neck = h * 0.025;
  const torsoLen = h - legLen - neck - headR * 2;
  const legR = h * 0.034, hip = h * 0.05;
  for (const s of [-1, 1]) {
    const leg = mesh(new THREE.CapsuleGeometry(legR, legLen - legR * 2, 4, 10), pants);
    leg.position.set(s * hip, legLen / 2, 0);
    g.add(leg);
  }
  const tR = h * (kid ? 0.08 : 0.085);
  const torso = mesh(new THREE.CapsuleGeometry(tR, Math.max(0.01, torsoLen - tR * 1.2), 4, 14), top);
  torso.scale.set(1.15, 1, 0.65);
  torso.position.y = legLen + torsoLen / 2 - tR * 0.2;
  g.add(torso);
  const armR = h * 0.024, armLen = h * (kid ? 0.3 : 0.34);
  for (const s of [-1, 1]) {
    const arm = mesh(new THREE.CapsuleGeometry(armR, armLen - armR * 2, 4, 10), skin);
    arm.position.set(s * (tR * 1.15 + armR * 1.1), legLen + torsoLen - armLen / 2 - tR * 0.1, 0);
    arm.rotation.z = s * 0.08;
    g.add(arm);
  }
  const head = mesh(new THREE.SphereGeometry(headR, 20, 16), skin);
  head.position.y = legLen + torsoLen + neck + headR;
  const cap = mesh(new THREE.SphereGeometry(headR * 1.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair);
  cap.position.copy(head.position);
  cap.position.z -= headR * 0.06;
  cap.rotation.x = -0.25;
  g.add(head, cap);
  return g;
}

/** Fill in defaults and clamp to the current room's limits. */
export function resolveParams(type, params, ctx) {
  const entry = CATALOG[type];
  const defs = entry.params ? entry.params(ctx) : {};
  const out = {};
  for (const [k, d] of Object.entries(defs)) {
    let v = params?.[k] ?? d.default;
    if (d.type === 'range') v = Math.min(Math.max(d.min, d.max), Math.max(d.min, Number(v)));
    out[k] = v;
  }
  return out;
}

export function defaultParams(type, ctx) {
  return resolveParams(type, {}, ctx);
}
