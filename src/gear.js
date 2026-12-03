// The gear actually bought for the gym (Amazon order, Nov 2026). Same conventions as catalog.js:
//   floor:   origin on the mat surface, footprint centered on the origin.
//   ceiling: origin at the bottom of the joists (y = 0), hangs down (negative y).
//   wall:    origin on the finished back-wall face at mat height; extends toward +z.
// Sizes come from the listings; anything the listing didn't give is marked "est.".
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { IN, rng } from './units.js';
import { woodTexture } from './textures.js';

const cache = new Map();
const cm = (color, o = {}) => {
  const k = color + JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }));
  return cache.get(k);
};
const M = {
  steel: cm('#c4c8ce', { metalness: 0.85, roughness: 0.3 }),
  strap: cm('#1c1d21', { roughness: 0.9 }),
  rope: cm('#c9a46a', { roughness: 1 }),
  poly: cm('#e9e4d8', { roughness: 0.9 }),
  wood: cm('#e3c393', { roughness: 0.7 }),
  ply: cm('#e8d2a8', { roughness: 0.8 }),
  black: cm('#222327', { roughness: 0.8 }),
};
// Same UV-prefinished birch plywood as the wall sheets (walls.js).
let birchMat = null;
const birch = () => {
  if (birchMat) return birchMat;
  const grain = woodTexture().clone();
  grain.center.set(0.5, 0.5);
  grain.rotation = Math.PI / 2;
  grain.needsUpdate = true;
  return (birchMat = new THREE.MeshStandardMaterial({ color: '#f6e2b8', map: grain, roughness: 0.85 }));
};
const RAINBOW = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#5e35b1', '#d81b60'];

const mesh = (geo, mat) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};
const box = (w, h, d, mat) => mesh(new THREE.BoxGeometry(w, h, d), mat);
const rbox = (w, h, d, r, mat) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.max(0.001, Math.min(r, w / 2, h / 2, d / 2) - 0.001)), mat);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
function rod(a, b, r, mat, seg = 10) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = mesh(new THREE.CylinderGeometry(r, r, Math.max(1e-4, dir.length()), seg), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  return m;
}
function eyeBolt(x, z) {
  const g = new THREE.Group();
  const plate = box(0.11, 0.03, 0.28, M.steel);
  plate.position.y = -0.015;
  const ring = mesh(new THREE.TorusGeometry(0.06, 0.016, 8, 18), M.steel);
  ring.position.y = -0.1;
  g.add(plate, ring);
  g.position.set(x, 0, z);
  return g;
}
function biner(x, y, z, s = 1) {
  const c = mesh(new THREE.TorusGeometry(0.07 * s, 0.012, 6, 16), M.steel);
  c.scale.y = 1.6;
  c.position.set(x, y, z);
  return c;
}
/** Strap from the eye bolt down to y (a tree/daisy strap: the listings all ship one). */
function strapDown(g, y, z = 0) {
  const top = -0.17;
  if (y < top - 0.02) {
    const s = box(0.012, top - y, 0.09, M.strap);
    s.position.set(0, (top + y) / 2, z);
    g.add(s);
  }
  g.add(biner(0, y, z));
}

const range = (label, min, max, def, step = IN, fmt) => ({ type: 'range', label, min, max, default: def, step, fmt });
const color = (label, def) => ({ type: 'color', label, default: def });
const select = (label, options, def) => ({ type: 'select', label, options, default: def });
const count = (v) => `${v}`;
const swingLen = (ctx, low) => Math.max(0.5, ctx.drop - low);

// ---- back wall helpers ------------------------------------------------------
/** Back-wall stud centers (ft, world x) for the lower and upper walls, from the wall model. */
function studsOf(ctx) {
  const b = ctx.sheets?.layout?.back;
  if (!b) return { lower: [], upper: [], bayX: 0 };
  return { lower: b.lower.map((v) => v * IN), upper: b.upper.map((v) => v * IN), bayX: (b.bayX || 0) * IN };
}
/** Heights (ft above the mats) where nothing may be bolted: the sewer-pipe band, ±1". */
function bandAboveMats(ctx) {
  if (!ctx.band) return null;
  return { y0: ctx.band.y0 - ctx.matTop - IN, y1: ctx.band.y1 - ctx.matTop + IN };
}
/** Centers of the 14½"–17" stud bays, where a 17" handle's two end plates land on studs. */
function bayCenters(ctx) {
  const s = studsOf(ctx).lower;
  const out = [];
  for (let i = 0; i + 1 < s.length; i++) {
    const gap = s[i + 1] - s[i];
    if (gap > 14 * IN && gap < 17.5 * IN) out.push((s[i] + s[i + 1]) / 2);
  }
  return out;
}

export const GEAR = {
  // ======================= BACK WALL =======================================
  holdsKit: {
    name: 'Climbing holds ×25 + knotted rope (ZENFUN)',
    icon: '🧗',
    group: 'mine',
    mount: 'wall',
    posAware: true,
    depends: (ctx) => ctx.platforms, // re-lay out when the platform moves
    params: (ctx) => ({
      width: range('Spread width', 3, 20, 7, 0.5),
      bottom: range('Lowest hold', 0.5, 3, 10 * IN, IN),
      top: range('Highest hold', 4, Math.max(4.1, ctx.wallTop - ctx.matTop - 0.6), 7.25, IN),
      holds: range('Holds', 5, 150, 25, 1, count),
      seed: range('Layout #', 1, 50, 4, 1, (v) => `#${v}`),
      rope: select('8½′ knotted rope', ['yes', 'no'], 'yes'),
    }),
    footprint: (p) => ({ w: p.width, d: 0.4 }),
    height: (p) => p.top,
    note: 'T-nuts go in from the back of each sheet before it is hung. Holds land only in stud bays (≥2" off any stud), never in the pipe band or the drain bay.',
    build(p, ctx, it) {
      const g = new THREE.Group();
      const cx = it?.x ?? ctx.L / 2;
      const { lower, upper, bayX } = studsOf(ctx);
      const band = bandAboveMats(ctx);
      const clearOfStuds = (wx, y) => {
        const studs = band && y > band.y1 ? upper : lower;
        return studs.every((c) => Math.abs(c - wx) > 0.75 * IN + 2 * IN);
      };
      const ok = (lx, y) => {
        const wx = cx + lx;
        if (wx < Math.max(bayX, 0) + 3 * IN || wx > ctx.L - 3 * IN) return false;
        // Over a built platform: only above its deck (clear of the ledger), never under it.
        for (const pl of ctx.platforms || []) if (wx > pl.x0 - 3 * IN && wx < pl.x1 && y < pl.deck + 5 * IN) return false;
        if (band && y > band.y0 - 3 * IN && y < band.y1 + 3 * IN) return false;
        return clearOfStuds(wx, y);
      };
      const r = rng(p.seed * 7919);
      const pts = [];
      const minD = 0.75;
      for (let tries = 0; pts.length < p.holds && tries < 12000; tries++) {
        const lx = -p.width / 2 + 0.2 + r() * (p.width - 0.4);
        const y = p.bottom + r() * (p.top - p.bottom);
        const d = tries < 8000 ? minD : minD * 0.6;
        if (!ok(lx, y) || pts.some((q) => Math.hypot(q[0] - lx, q[1] - y) < d)) continue;
        pts.push([lx, y]);
      }
      const colors = ['#f57c00', '#e53935', '#2e7d32', '#283593', '#fbc02d'];
      const geo = new THREE.SphereGeometry(1, 14, 10);
      const holeGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10);
      pts.forEach(([x, y], i) => {
        const hold = new THREE.Group();
        const blob = mesh(geo, cm(colors[i % 5], { roughness: 0.75 }));
        blob.scale.set(0.24, 0.17, 0.11);
        blob.position.z = 0.03;
        const holes = [-0.08, 0.08].map((hx) => {
          const h = mesh(holeGeo, M.black);
          h.rotation.x = Math.PI / 2;
          h.position.set(hx, 0.02, 0.135);
          return h;
        });
        hold.add(blob, ...holes);
        hold.rotation.z = (r() - 0.5) * 1.6;
        hold.position.set(x, y, 0);
        g.add(hold);
      });
      if (p.rope === 'yes') {
        // Hangs from an eye bolt in the upper wall's top plate, in front of the sheet.
        const yTop = ctx.wallTop - ctx.matTop - 0.35;
        const yEnd = Math.max(0.05, yTop - 8.5);
        const rx = 0;
        g.add(mesh(new THREE.TorusGeometry(0.06, 0.016, 8, 18), M.steel).translateY(yTop + 0.05).translateZ(0.08));
        g.add(rod(V(rx, yTop, 0.12), V(rx, yEnd, 0.14), 0.045, M.rope, 8));
        for (let y = yTop - 1.4; y > yEnd + 0.4; y -= 1.4) {
          const k = mesh(new THREE.SphereGeometry(0.1, 10, 8), M.rope);
          k.scale.y = 0.8;
          k.position.set(rx, y, 0.13);
          g.add(k);
        }
        const slack = mesh(new THREE.TorusGeometry(0.22, 0.045, 6, 20, Math.PI * 1.2), M.rope);
        slack.rotation.x = -Math.PI / 2;
        slack.position.set(rx + 0.2, 0.05, 0.3);
        if (yTop - 8.5 < 0.05) g.add(slack);
      }
      return g;
    },
  },

  handles: {
    name: 'Monkey-bar handles 17″ ×6 (ESPETS)',
    icon: '🟦',
    group: 'mine',
    mount: 'wall',
    snapX: (x, ctx) => {
      const c = bayCenters(ctx);
      return c.length ? c.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)) : x;
    },
    params: () => ({
      count: range('Handles', 1, 12, 6, 1, count),
      bottom: range('Lowest rung', 4 * IN, 2, 10 * IN, IN),
      pitch: range('Rung spacing', 8 * IN, 16 * IN, 10 * IN, 0.5 * IN),
      color: color('Color', '#1e63d6'),
    }),
    footprint: () => ({ w: 17.2 * IN, d: 0.35 }),
    height: (p) => p.bottom + (p.count - 1) * p.pitch,
    note: 'Snaps to the middle of a 16" stud bay so both end plates screw into studs. Rungs skip the pipe band.',
    build(p, ctx) {
      const g = new THREE.Group();
      const mat = cm(p.color, { roughness: 0.35, metalness: 0.2 });
      const band = bandAboveMats(ctx);
      const half = 7.9 * IN, out = 3.2 * IN, r = 0.5 * IN;
      let y = p.bottom;
      for (let i = 0; i < p.count; i++) {
        if (band && y > band.y0 - 2 * IN && y < band.y1 + 2 * IN) y = band.y1 + 2 * IN;
        if (y > ctx.wallTop - ctx.matTop - 0.4) break;
        for (const s of [-1, 1]) {
          const plate = rbox(1.4 * IN, 2.6 * IN, 0.15 * IN, 0.3 * IN, mat);
          plate.position.set(s * half, y, 0.08 * IN);
          g.add(plate, rod(V(s * half, y, 0.1 * IN), V(s * half, y, out), r, mat, 12));
          const elbow = mesh(new THREE.SphereGeometry(r, 12, 8), mat);
          elbow.position.set(s * half, y, out);
          g.add(elbow);
        }
        g.add(rod(V(-half, y, out), V(half, y, out), r, mat, 12));
        y += p.pitch;
      }
      return g;
    },
  },

  // ======================= HANGING =========================================
  cocoon: {
    name: 'Sensory cocoon swing (Bradoro)',
    icon: '🫧',
    group: 'mine',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({
      hang: range('Bottom of pod', 0.5, ctx.drop - 5.4, 1, IN),
      color: color('Fabric', '#1f5fbf'),
    }),
    footprint: () => ({ w: 2, d: 2 }),
    lowest: (p) => p.hang,
    zone: () => ({ w: 3.5, d: 3 }),
    build(p, ctx) {
      const g = new THREE.Group();
      const L = 4.6; // 60" fabric, doubled and gathered: ~4½' pod
      const yB = -(ctx.drop - p.hang), yT = yB + L;
      g.add(eyeBolt(0, 0));
      const sw = box(0.07, 0.18, 0.07, M.steel);
      sw.position.y = -0.24;
      g.add(sw);
      strapDown(g, yT + 0.12);
      const prof = [[0.03, 0], [0.18, -0.35], [0.45, -1.2], [0.78, -2.3], [0.95, -3.3], [0.86, -3.95], [0.55, -4.4], [0.001, L]].map(([r, y]) => new THREE.Vector2(r, y === L ? -L : y));
      const mat = cm(p.color, { roughness: 0.95, side: THREE.DoubleSide });
      const pod = mesh(new THREE.LatheGeometry(prof, 40, Math.PI * 0.22, Math.PI * 1.56), mat);
      pod.position.y = yT;
      pod.scale.set(1, 1, 0.8);
      g.add(pod);
      return g;
    },
  },

  ropeDisc: {
    name: 'Rope swing + disc (DECORLIFE)',
    icon: '🔴',
    group: 'mine',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({
      hang: range('Disc height', 0.5, Math.max(0.6, ctx.drop - 6.5), 1.25, IN),
      color: color('Disc', '#e53935'),
    }),
    footprint: () => ({ w: 1, d: 1 }),
    lowest: (p) => p.hang,
    zone: () => ({ w: 4, d: 4 }),
    build(p, ctx) {
      const g = new THREE.Group();
      const yD = -(ctx.drop - p.hang), yT = yD + 6;
      g.add(eyeBolt(0, 0));
      strapDown(g, yT + 0.1);
      g.add(rod(V(0, yT, 0), V(0, yD, 0), 0.055, M.rope, 8));
      const disc = mesh(new THREE.CylinderGeometry(0.49, 0.45, 0.09, 36), cm(p.color, { roughness: 0.45 }));
      disc.position.y = yD;
      g.add(disc);
      ['#43a047', '#fb8c00', '#1e88e5', '#fdd835'].forEach((c, i) => {
        const cup = mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.12, 20), cm(c, { roughness: 0.45 }));
        cup.position.y = yD + 1.1 + i * 1.15;
        g.add(cup);
      });
      return g;
    },
  },

  twister: {
    name: 'Ninja twister spinner (Yamiprobi)',
    icon: '🌀',
    group: 'mine',
    mount: 'ceiling',
    snapJoist: true,
    params: (ctx) => ({ hang: range('Handle height', 3, ctx.drop - 0.8, 4.75, IN) }),
    footprint: () => ({ w: 1.3, d: 0.6 }),
    lowest: (p) => p.hang - 0.1,
    zone: () => ({ w: 1.6, d: 1.6 }),
    build(p, ctx) {
      const g = new THREE.Group();
      const y = -(ctx.drop - p.hang);
      const red = cm('#e53935', { roughness: 0.4 });
      g.add(eyeBolt(0, 0));
      strapDown(g, y + 0.6);
      g.add(rod(V(0, y + 0.55, 0), V(0, y + 0.2, 0), 0.03, M.rope, 6));
      g.add(mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 16), M.steel).translateY(y + 0.18));
      const hub = mesh(new THREE.SphereGeometry(0.2, 18, 14), red);
      hub.position.y = y;
      g.add(hub);
      for (const s of [-1, 1]) {
        const wing = rbox(0.5, 0.09, 0.13, 0.04, red);
        wing.position.set(s * 0.36, y + 0.06, 0);
        wing.rotation.z = s * 0.28;
        g.add(wing);
      }
      return g;
    },
  },

  ninjaLine: {
    name: 'Ninja rings / wheels / bars (Rainbow Craft)',
    icon: '⭕',
    group: 'mine',
    mount: 'ceiling',
    // One attachment per joist: even counts sit half a bay off the center joist.
    snapX: (x, ctx, p) => {
      const sp = ctx.spacingIn * IN;
      const n = lineKinds(p).length;
      const off = n % 2 ? 0 : sp / 2;
      const xs = ctx.joistXs;
      if (!xs.length) return x;
      return xs.reduce((a, b) => (Math.abs(b + off - x) < Math.abs(a + off - x) ? b : a)) + off;
    },
    params: (ctx) => ({
      set: select('Attachments', ['7 rings', '2 wheels + 2 bars', 'all 11'], '7 rings'),
      hang: range('Grip height', 3, ctx.drop - 1, 4.75, IN),
    }),
    footprint: (p) => ({ w: (lineKinds(p).length - 1) * (16 * IN) + 0.7, d: 0.7 }),
    lowest: (p) => p.hang - 0.35,
    zone: (p) => ({ w: (lineKinds(p).length - 1) * (16 * IN) + 0.7, d: 2.5 }),
    build(p, ctx) {
      const g = new THREE.Group();
      const kinds = lineKinds(p);
      const sp = ctx.spacingIn * IN;
      const y = -(ctx.drop - p.hang);
      kinds.forEach((k, i) => {
        const x = (i - (kinds.length - 1) / 2) * sp;
        const a = new THREE.Group();
        a.position.x = x;
        a.add(eyeBolt(0, 0));
        const top = k.t === 'ring' ? y + 1.05 : y + 1.2;
        strapDown(a, top + 0.08);
        const col = cm(k.c, { roughness: 0.4 });
        if (k.t === 'ring') {
          a.add(rod(V(0, top, 0), V(0, y + 0.55, 0), 0.025, cm(k.c, { roughness: 0.9 }), 6));
          for (const yy of [top - 0.2, top - 0.45]) {
            const grip = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 10), col);
            grip.position.y = yy;
            a.add(grip);
          }
          const hoop = mesh(new THREE.TorusGeometry(0.27, 0.014, 6, 24), M.steel);
          hoop.position.y = y + 0.27;
          hoop.rotation.y = Math.PI / 2;
          const handle = mesh(new THREE.TorusGeometry(0.27, 0.045, 8, 20, Math.PI * 0.75), col);
          handle.rotation.set(0, Math.PI / 2, -Math.PI * 0.875);
          handle.position.y = y + 0.27;
          a.add(hoop, handle);
        } else if (k.t === 'wheel') {
          a.add(rod(V(0, top, 0), V(0, y, 0), 0.025, M.rope, 6));
          const w = mesh(new THREE.CylinderGeometry(0.38, 0.36, 0.08, 28), col);
          w.position.y = y;
          a.add(w);
        } else {
          const apex = y + 0.75;
          a.add(rod(V(0, top, 0), V(0, apex, 0), 0.025, cm(k.c, { roughness: 0.9 }), 6));
          for (const s of [-1, 1]) a.add(rod(V(0, apex, 0), V(0, y, s * 0.5), 0.02, cm(k.c, { roughness: 0.9 }), 6));
          a.add(rod(V(0, y, -0.55), V(0, y, 0.55), 0.05, col, 12));
        }
        g.add(a);
      });
      return g;
    },
  },

  cargoNet: {
    name: 'Cargo climbing net 4′×8′ (JumpTrzz)',
    icon: '🕸️',
    group: 'mine',
    mount: 'ceiling',
    snapJoist: false, // snapX handles it (along one joist, or across them)
    posAware: true,
    // While you drag it, it turns so its 8′ length runs to the nearest wall (back, or a side wall it's beside).
    // Dropped near the open end of a side wall, it lines up as another 4′ of that wall instead.
    orient: (it, ctx, p) => {
      const t = nearestWall(p, ctx, it);
      if (t?.ext) return { rot: 90, x: t.x, z: t.z };
      return t ? (t.dz ? 0 : 90) : null;
    },
    // Spanning across the joists (not along one), it centers half a bay over so its 4 bolts land on joists.
    snapX: (x, ctx, p, it) => {
      const rot = (((Math.round(it?.rot || 0) % 180) + 180) % 180);
      const half = rot >= 45 && rot <= 135 ? 0 : (ctx.spacingIn * IN) / 2;
      const xs = ctx.joistXs.map((j) => j + half).filter((v) => v <= ctx.L);
      return xs.length ? xs.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a)) : x;
    },
    params: (ctx) => ({
      top: range('Top below joists', 0.2, Math.max(0.25, ctx.drop - 7.5), 0.25, IN),
      tie: select('Bottom tied to', ['nearest wall', 'hangs free'], 'nearest wall'),
    }),
    footprint: () => ({ w: 4, d: 0.3 }),
    floorRect: (p, ctx, it) => {
      const t = netTie(p, ctx, it);
      if (!t || t.ext) return null;
      const half = 2;
      if (t.dz) {
        const [a, b] = t.dz < 0 ? [t.face, it.z + 0.15] : [it.z - 0.15, t.face];
        return { x0: it.x - half, x1: it.x + half, z0: a, z1: b };
      }
      const [a, b] = t.dx < 0 ? [t.face, it.x + 0.15] : [it.x - 0.15, t.face];
      return { x0: a, x1: b, z0: it.z - half, z1: it.z + half };
    },
    lowest: (p, ctx, it) => netTie(p, ctx, it)?.bottom ?? 0,
    note: 'Default: hangs straight in line with the 4′ wall, from its end out to 8′, like another 4′ of wall (top on joist 0, near edge laced to the wall\'s end stud). Drag it anywhere else: it turns to face the nearest wall within 8′ and its bottom ties to a 2x4 cleat screwed into that wall\'s studs, pulled taut so it slopes for climbing. Top: 4 eye bolts into the joists (along one joist when it faces a side wall, across four when it faces the back wall). Out of reach of every wall, it hangs free.',
    build(p, ctx, it) {
      const g = new THREE.Group();
      const W = 4, LEN = 8;
      const y0 = -p.top, cell = 4.7 * IN + 0.47 * IN;
      const t = it && netTie(p, ctx, it);
      // The bottom edge, in the net's own frame: straight down, or out to the wall (local ±z).
      let dy = -Math.min(LEN, ctx.drop - p.top - 0.02), dz = 0;
      if (t && !t.ext) {
        const dir = new THREE.Vector3(t.dx, 0, t.dz).applyAxisAngle(UP, ((it.rot || 0) * Math.PI) / 180);
        dz = Math.sign(dir.z) * t.dist;
        dy = -(ctx.drop - p.top - t.bottom);
      }
      const H = Math.hypot(dy, dz);
      const at = (u, s) => V(u, y0 + dy * s, dz * s); // u across the net, s 0 (top) → 1 (bottom)
      const nx = Math.round(W / cell), ny = Math.round(H / cell);
      const blue = cm('#1e88e5', { roughness: 0.95 }), red = cm('#e53935', { roughness: 0.95 });
      const r = 0.24 * IN;
      for (let i = 0; i <= nx; i++) {
        const x = -W / 2 + (i * W) / nx;
        g.add(rod(at(x, 0), at(x, 0.5), r, blue, 5));
        g.add(rod(at(x, 0.5), at(x, 1), r, red, 5));
      }
      for (let j = 0; j <= ny; j++) {
        g.add(rod(at(-W / 2, j / ny), at(W / 2, j / ny), r, j <= ny / 2 ? blue : red, 5));
      }
      const knots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5 * IN, 6, 5), cm('#3a6fb0', { roughness: 0.95 }), (nx + 1) * (ny + 1));
      const m4 = new THREE.Matrix4();
      let n = 0;
      for (let i = 0; i <= nx; i++)
        for (let j = 0; j <= ny; j++) {
          m4.makeTranslation(at(-W / 2 + (i * W) / nx, j / ny));
          knots.setMatrixAt(n++, m4);
          knots.setColorAt(n - 1, new THREE.Color(j <= ny / 2 ? '#1565c0' : '#c62828'));
        }
      if (t?.ext) {
        // Wall extension: the near edge laces to the side wall's end stud, top to bottom.
        const u = -W / 2;
        for (let s = 0.04; s < 1; s += 0.085) {
          const lace = mesh(new THREE.TorusGeometry(0.06, 0.012, 5, 12), M.rope);
          lace.rotation.y = Math.PI / 2;
          lace.position.copy(at(u - 0.05, s));
          g.add(lace);
        }
      } else if (t) {
        // 2x4 cleat on the wall (screwed into the studs), with the bottom rope lashed to it.
        const cleat = box(W + 4 * IN, 3.5 * IN, 1.5 * IN, M.wood);
        cleat.position.copy(at(0, 1)).add(V(0, 0, Math.sign(dz) * 0.75 * IN));
        g.add(cleat);
      }
      knots.castShadow = true;
      g.add(knots);
      const across = it && ((((Math.round(it.rot || 0) % 180) + 180) % 180) < 45 || (((Math.round(it.rot || 0) % 180) + 180) % 180) > 135);
      const onJoist = (u) => {
        const xs = ctx.allJoistXs || ctx.joistXs;
        const wx = it.x + u;
        return xs.reduce((a, b) => (Math.abs(b - wx) < Math.abs(a - wx) ? b : a)) - it.x;
      };
      for (const x of [-W / 2, -W / 6, W / 6, W / 2]) {
        const sp = 16 * IN;
        const bx = across ? onJoist(x) : Math.round(x / sp) * sp;
        g.add(eyeBolt(bx, 0));
        g.add(rod(V(bx, -0.12, 0), V(x, y0, 0), 0.02, M.strap, 5));
      }
      return g;
    },
  },

  // ======================= BUILT IN ========================================
  platform: {
    name: 'Corner platform 4′×8′ (built)',
    icon: '🟫',
    group: 'floor',
    mount: 'floor',
    params: () => ({
      width: range('Along the back wall', 2, 6, 4, IN),
      depth: range('Out along the 8′ wall', 2, 8, 8, IN),
      height: range('Deck height', 1.5, 5, 4, IN),
      ladder: select('Ladder', ['none', 'front'], 'none'),
    }),
    footprint: (p) => ({ w: p.width, d: p.depth }),
    height: (p) => p.height,
    note: 'Suspended: nothing touches the floor. Back edge on a 2x6 ledger screwed into the back-wall studs, right edge on a ledger along the 8′ wall, and the open corner hangs from the joists on a 4x4 post. Doubled 2x6 rim on the open side, joists 16" o.c. Deck, fascia and the post wrap are the same ¾" birch plywood as the walls. No railing. Kids climb up the red handles at the back.',
    build(p, ctx) {
      const g = new THREE.Group();
      const { width: w, depth: d, height: h } = p;
      const T = 1.5 * IN, D6 = 5.5 * IN, ply = 0.75 * IN;
      const top = h - ply;
      const deck = rbox(w, ply, d, 0.2 * IN, birch());
      deck.position.set(0, h - ply / 2, 0);
      g.add(deck);
      const board = (sx, sz, x, z) => {
        const b = box(sx, D6, sz, M.wood);
        b.position.set(x, top - D6 / 2, z);
        g.add(b);
      };
      // Ledgers (back = -z, right = +x), rims on the open sides (left doubled), joists across the short way.
      board(w, T, 0, -d / 2 + T / 2);
      board(T, d - 2 * T, w / 2 - T / 2, 0);
      board(w, T, 0, d / 2 - T / 2);
      board(2 * T, d - 2 * T, -w / 2 + T, 0);
      for (let z = -d / 2 + 16 * IN; z < d / 2 - 8 * IN; z += 16 * IN) board(w - 4 * T, T, T / 2, z);
      // Hanger post at the open corner: 4x4 from the bottom of the rim up to the joists, wrapped in plywood.
      const postBot = top - D6;
      const postH = Math.max(0.1, (ctx?.drop ?? 8.25) - postBot);
      const post = box(5 * IN, postH, 5 * IN, birch());
      post.position.set(-w / 2 + 2.5 * IN, postBot + postH / 2, d / 2 - 2.5 * IN);
      g.add(post);
      // Plywood fascia over the rims on the two open sides (left and front).
      const fh = D6 + ply;
      const fl = box(ply, fh, d, birch());
      fl.position.set(-w / 2 - ply / 2, h - fh / 2, 0);
      const ff = box(w + ply, fh, ply, birch());
      ff.position.set(-ply / 2, h - fh / 2, d / 2 + ply / 2);
      g.add(fl, ff);
      if (p.ladder === 'front') {
        const lw = 16 * IN;
        const cx = 0;
        for (const s of [-1, 1]) {
          const rail = box(T, h, T, M.wood);
          rail.position.set(cx + (s * lw) / 2, h / 2, d / 2 + 0.75 * IN);
          g.add(rail);
        }
        for (let y = 9 * IN; y < h - 3 * IN; y += 9 * IN) g.add(rod(V(cx - lw / 2, y, d / 2 + 0.75 * IN), V(cx + lw / 2, y, d / 2 + 0.75 * IN), 0.5 * IN, M.wood, 10));
      }
      return g;
    },
  },

  joistBars: {
    name: 'Monkey bars across the joists (all 12 ESPETS handles)',
    icon: '🐒',
    group: 'mine',
    mount: 'ceiling',
    // One handle per joist, running along it: even counts sit half a bay off the center joist.
    snapX: (x, ctx, p) => {
      const sp = ctx.spacingIn * IN;
      const off = p.count % 2 ? 0 : sp / 2;
      const xs = ctx.joistXs;
      if (!xs.length) return x;
      return xs.reduce((a, b) => (Math.abs(b + off - x) < Math.abs(a + off - x) ? b : a)) + off;
    },
    params: () => ({
      count: range('Handles', 2, 12, 12, 1, count),
      colors: select('Colors', ['alternate blue / red', 'blue then red'], 'alternate blue / red'),
    }),
    footprint: (p) => ({ w: (p.count - 1) * (16 / 12) + 0.25, d: 17.2 * IN }),
    lowest: (p, ctx) => ctx.drop - 4.2 * IN,
    note: 'Each 17″ handle screws flat to the bottom of one joist (both plates in the same joist), so the rungs run along the joists and you travel across them, 16″ apart. Grips sit ≈4″ under the joists (≈7′-11″ above the mats): reach them from the Swedish ladder at one end and the platform deck at the other. 16″ is a long reach for a 4–5 year old, so expect to spot them, and keep the gas line, wires and pipes off these joist bottoms.',
    build(p, ctx) {
      const g = new THREE.Group();
      const sp = ctx.spacingIn * IN;
      const blue = cm('#1e63d6', { roughness: 0.35, metalness: 0.2 }), red = cm('#e53935', { roughness: 0.35, metalness: 0.2 });
      const half = 7.9 * IN, out = 3.2 * IN, r = 0.5 * IN;
      for (let i = 0; i < p.count; i++) {
        const x = (i - (p.count - 1) / 2) * sp;
        const mat = p.colors === 'blue then red' ? (i < p.count / 2 ? blue : red) : i % 2 ? red : blue;
        for (const s of [-1, 1]) {
          const plate = rbox(1.4 * IN, 0.15 * IN, 2.6 * IN, 0.3 * IN, mat);
          plate.position.set(x, -0.08 * IN, s * half);
          const elbow = mesh(new THREE.SphereGeometry(r, 12, 8), mat);
          elbow.position.set(x, -out, s * half);
          g.add(plate, rod(V(x, -0.1 * IN, s * half), V(x, -out, s * half), r, mat, 12), elbow);
        }
        g.add(rod(V(x, -out, -half), V(x, -out, half), r, mat, 12));
      }
      return g;
    },
  },

  knotRope: {
    name: 'Knotted rope 8½′ (from the ZENFUN kit)',
    icon: '🪢',
    group: 'mine',
    mount: 'ceiling',
    snapJoist: true,
    params: () => ({}),
    footprint: () => ({ w: 0.5, d: 0.5 }),
    lowest: () => 0,
    note: 'Hangs from an eye bolt in a joist beside the monkey bars, next to the climbing holds: a way down (or up) partway across. 8½′ of rope on an 8′-3″ drop, so the tail rests on the mat.',
    build(p, ctx) {
      const g = new THREE.Group();
      g.add(eyeBolt(0, 0));
      const top = -0.16, end = Math.max(0.04 - ctx.drop, top - 8.5);
      g.add(rod(V(0, top, 0), V(0, end, 0), 0.045, M.rope, 8));
      for (let y = top - 1.4; y > end + 0.4; y -= 1.4) {
        const k = mesh(new THREE.SphereGeometry(0.1, 10, 8), M.rope);
        k.scale.y = 0.8;
        k.position.y = y;
        g.add(k);
      }
      if (top - 8.5 < 0.04 - ctx.drop) {
        const tail = mesh(new THREE.TorusGeometry(0.2, 0.045, 6, 20, Math.PI * 1.1), M.rope);
        tail.rotation.x = -Math.PI / 2;
        tail.position.set(0.18, 0.06 - ctx.drop, 0);
        g.add(tail);
      }
      return g;
    },
  },

  swedishLadder: {
    name: 'Swedish ladder / wall bars (built, on the 4′ wall)',
    icon: '🪜',
    group: 'floor',
    mount: 'floor',
    params: (ctx) => ({
      width: range('Width', 2, 3.5, 32 * IN, IN),
      height: range('Height', 6, Math.max(6.1, (ctx?.drop ?? 8.25) - 1 * IN), Math.max(6.1, (ctx?.drop ?? 8.25) - 3 * IN), IN),
      pitch: range('Rung spacing', 5 * IN, 8 * IN, 6 * IN, 0.5 * IN),
    }),
    footprint: () => ({ w: 32 * IN + 0.1, d: 0.4 }),
    height: (p) => p.height,
    note: 'Classic wall bars: two 1½″×4″ hardwood rails standing straight out from the 4′ wall, lagged through 2x4 blocking into its studs, with 1¼″ round rungs every 6″, set about 3″ off the wall. It runs nearly to the joists, so from the top rungs a kid can reach the first monkey bar.',
    build(p) {
      const g = new THREE.Group();
      const { width: w, height: h } = p;
      const back = -0.4 / 2; // against the wall (local -z), same as the rung ladder
      const wood = cm('#d9b37a', { roughness: 0.55 });
      for (const s of [-1, 1]) {
        const rail = rbox(1.5 * IN, h, 4 * IN, 0.3 * IN, wood);
        rail.position.set((s * (w - 1.5 * IN)) / 2, h / 2, back + 2 * IN);
        g.add(rail);
      }
      for (let y = p.pitch; y < h - 2 * IN; y += p.pitch) {
        g.add(rod(V(-w / 2 + 1.5 * IN, y, back + 2.75 * IN), V(w / 2 - 1.5 * IN, y, back + 2.75 * IN), 0.625 * IN, cm('#c99a5b', { roughness: 0.5 }), 12));
      }
      return g;
    },
  },

  rungLadder: {
    name: 'Wooden rung ladder (built, on the 4′ wall)',
    icon: '🪜',
    group: 'floor',
    mount: 'floor',
    params: () => ({
      width: range('Width', 1.5, 3.5, 30 * IN, IN),
      height: range('Height', 4, 7.75, 7, IN),
      pitch: range('Rung spacing', 6 * IN, 12 * IN, 8 * IN, 0.5 * IN),
    }),
    footprint: (p) => ({ w: p.width, d: 0.35 }),
    height: (p) => p.height,
    note: 'Two 2x4 uprights screwed flat to the 4′ wall studs, with 1¼" hardwood dowel rungs set 2½" off the wall so little hands wrap all the way round. Rungs every 8" suit a 4–5 year old.',
    build(p) {
      const g = new THREE.Group();
      const { width: w, height: h } = p;
      const back = -0.35 / 2; // against the wall (local -z)
      for (const s of [-1, 1]) {
        const up = rbox(3.5 * IN, h, 1.5 * IN, 0.25 * IN, M.wood);
        up.position.set((s * (w - 3.5 * IN)) / 2, h / 2, back + 0.75 * IN);
        g.add(up);
        const stand = rbox(3.5 * IN, h, 1.5 * IN, 0.25 * IN, M.wood); // spacer block so rungs stand off the wall
        stand.position.set((s * (w - 3.5 * IN)) / 2, h / 2, back + 2.25 * IN);
        g.add(stand);
      }
      for (let y = p.pitch; y < h - 2 * IN; y += p.pitch) {
        g.add(rod(V(-w / 2 + 1.75 * IN, y, back + 2.5 * IN), V(w / 2 - 1.75 * IN, y, back + 2.5 * IN), 0.625 * IN, cm('#c99a5b', { roughness: 0.5 }), 12));
      }
      return g;
    },
  },

  foamPit: {
    name: 'Foam pit (built, beside the platform)',
    icon: '🧽',
    group: 'floor',
    mount: 'floor',
    params: () => ({
      inW: range('Inside width', 3, 6, 4, IN),
      inD: range('Inside depth (out from wall)', 3, 6, 4, IN),
      wallH: range('Wall height', 1.5, 3, 26 * IN, IN),
      cube: select('Foam cubes', ['6″', '8″'], '6″'),
      pad: color('Wall cover', '#2b4fb3'),
    }),
    footprint: (p) => ({ w: p.inW + 1, d: p.inD + 1 }),
    height: (p) => p.wallH,
    note: (p) => {
      const cu = p.inW * p.inD * (p.wallH - 2 * IN);
      const per = p.cube === '8″' ? (8 * IN) ** 3 : (6 * IN) ** 3;
      const n = Math.round((cu / per) * 1.2 / 10) * 10;
      return `Sits on the gym mats (they're the bottom cushion). 2x4 frame + ¾" plywood walls, wrapped in 2" foam and vinyl, with 4" padded caps; screwed to the platform so it can't slide. ≈${Math.round(cu)} cu ft → about ${n} ${p.cube} cubes (filled ~20% over). Use flame-retardant (CAL TB 117) cubes.`;
    },
    build(p) {
      const g = new THREE.Group();
      const t = 6 * IN, W = p.inW + 2 * t, D = p.inD + 2 * t, H = p.wallH;
      const vinyl = cm(p.pad, { roughness: 0.45 });
      const cap = cm('#f2c230', { roughness: 0.45 });
      const capH = 4 * IN;
      // Four padded walls (front/back run full width, sides fit between).
      for (const s of [-1, 1]) {
        const fb = rbox(W, H - capH, t, 0.6 * IN, vinyl);
        fb.position.set(0, (H - capH) / 2, (s * (D - t)) / 2);
        const sd = rbox(t, H - capH, D - 2 * t, 0.6 * IN, vinyl);
        sd.position.set((s * (W - t)) / 2, (H - capH) / 2, 0);
        const c1 = rbox(W + IN, capH, t + 1.5 * IN, 1.5 * IN, cap);
        c1.position.set(0, H - capH / 2, (s * (D - t)) / 2);
        const c2 = rbox(t + 1.5 * IN, capH, D - 2 * t, 1.5 * IN, cap);
        c2.position.set((s * (W - t)) / 2, H - capH / 2, 0);
        g.add(fb, sd, c1, c2);
      }
      // Foam cubes: packed layers, the top layer jumbled and heaped a little.
      const c = p.cube === '8″' ? 8 * IN : 6 * IN;
      const nx = Math.max(1, Math.floor(p.inW / c)), nz = Math.max(1, Math.floor(p.inD / c));
      const layers = Math.max(1, Math.round((H - 2 * IN) / c));
      const colors = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fb8c00', '#8e24aa', '#f5f5f5'];
      const geo = new RoundedBoxGeometry(c * 0.96, c * 0.96, c * 0.96, 2, c * 0.18);
      const inst = new THREE.InstancedMesh(geo, cm('#ffffff', { roughness: 0.9 }), nx * nz * (layers + 1));
      const r = rng(11);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1), col = new THREE.Color();
      let n = 0;
      for (let l = 0; l <= layers; l++)
        for (let i = 0; i < nx; i++)
          for (let k = 0; k < nz; k++) {
            if (l === layers && r() < 0.45) continue; // heap: partial extra layer
            const top = l >= layers - 1;
            const jx = (r() - 0.5) * (p.inW / nx - c + (top ? c * 0.35 : 0));
            const jz = (r() - 0.5) * (p.inD / nz - c + (top ? c * 0.35 : 0));
            const x = -p.inW / 2 + ((i + 0.5) * p.inW) / nx + jx;
            const z = -p.inD / 2 + ((k + 0.5) * p.inD) / nz + jz;
            const y = c / 2 + l * c * 0.97 + (top ? (r() - 0.3) * c * 0.3 : 0);
            e.set(top ? (r() - 0.5) * 0.9 : (r() - 0.5) * 0.15, r() * Math.PI, top ? (r() - 0.5) * 0.9 : (r() - 0.5) * 0.15);
            m4.compose(V(x, y, z), q.setFromEuler(e), one);
            inst.setMatrixAt(n, m4);
            inst.setColorAt(n, col.set(colors[(r() * colors.length) | 0]));
            n++;
          }
      inst.count = n;
      inst.castShadow = inst.receiveShadow = true;
      g.add(inst);
      return g;
    },
  },

  // ======================= FLOOR ===========================================
  piklerSet: {
    name: '7-in-1 Pikler triangle + arch + ramp (EDOSTORY)',
    icon: '🔺',
    group: 'mine',
    mount: 'floor',
    params: () => ({ layout: select('Setup', ['triangle + arch + ramp', 'triangle + ramp', 'triangle only'], 'triangle + arch + ramp') }),
    footprint: (p) => ({ w: p.layout === 'triangle only' ? 2.7 : p.layout === 'triangle + ramp' ? 5 : 5.9, d: 2.2 }),
    height: () => 2.6,
    note: 'Sizes estimated (listing gives no dimensions): triangle ≈31″ tall × 31″ deep × 24″ wide, arch ≈36″ × 15″.',
    build(p) {
      const g = new THREE.Group();
      const H = 2.6, b = 1.3, half = 1.0;
      const full = p.layout === 'triangle + arch + ramp';
      const tx = p.layout === 'triangle only' ? 0 : full ? -1.55 : -1.15;
      // Triangle: two A-frames with rainbow rungs on both faces.
      const ladderGap = 0.06;
      for (const s of [-1, 1]) {
        const foot = V(tx + s * b, 0.04, 0), top = V(tx + s * ladderGap, H, 0);
        for (const z of [-half, half]) {
          const rail = rod(V(foot.x, foot.y, z), V(top.x, top.y, z), 0.07, M.wood, 4);
          rail.scale.set(1, 1, 0.45);
          g.add(rail);
        }
        for (let i = 1; i <= 7; i++) {
          const q = foot.clone().lerp(top, i / 8);
          g.add(rod(V(q.x, q.y, -half), V(q.x, q.y, half), 0.045, cm(RAINBOW[(i - 1) % 7], { roughness: 0.5 }), 12));
        }
      }
      // Ramp board (climbing holds one side): hooks on a rung, slopes down away from the triangle.
      if (p.layout !== 'triangle only') {
        const len = 2.85, hookY = 1.75;
        const hookX = tx + b * (1 - hookY / H) * (full ? 1 : -1);
        const dir = full ? 1 : -1;
        const endY = full ? 1.3 : 0.05;
        const dy = hookY - endY;
        const run = Math.sqrt(Math.max(0.01, len * len - dy * dy));
        const board = rbox(len, 0.06, 1.25, 0.02, M.ply);
        board.position.set(hookX + (dir * run) / 2, (hookY + endY) / 2 + 0.03, 0);
        board.rotation.z = dir > 0 ? -Math.atan2(dy, run) : Math.atan2(dy, run);
        g.add(board);
        const r = rng(5);
        for (let i = 0; i < 6; i++) {
          const t = (i + 0.7) / 6.5;
          const nub = mesh(new THREE.SphereGeometry(0.08, 10, 8), cm(RAINBOW[i % 7], { roughness: 0.6 }));
          nub.scale.set(1, 0.5, 1.3);
          nub.position.set(hookX + dir * run * t, hookY - dy * t + 0.09, (r() - 0.5) * 0.7);
          g.add(nub);
        }
      }
      // Arch / rocker: two curved sides with rainbow rungs.
      if (full) {
        const ax = 1.45, R = 1.55, AH = 1.25;
        const cy = AH - R; // circle center below the floor
        const phi = Math.acos(Math.max(-1, Math.min(1, -cy / R)));
        for (const z of [-half, half]) {
          const side = mesh(new THREE.TorusGeometry(R, 0.08, 6, 30, phi * 2), M.wood);
          side.rotation.z = Math.PI / 2 - phi;
          side.position.set(ax, cy, z);
          side.scale.z = 0.4;
          g.add(side);
        }
        for (let i = 0; i <= 8; i++) {
          const a = -phi + (i * 2 * phi) / 8;
          const x = ax + R * Math.sin(a), y = cy + R * Math.cos(a);
          g.add(rod(V(x, y, -half), V(x, y, half), 0.045, cm(RAINBOW[i % 7], { roughness: 0.5 }), 12));
        }
      }
      return g;
    },
  },

  foamBeam: {
    name: 'Folding foam balance beam 8′ (PreGymnastic)',
    icon: '➖',
    group: 'mine',
    mount: 'floor',
    params: () => ({ color: color('Color', '#1f4fd1') }),
    footprint: () => ({ w: 8, d: 0.5 }),
    height: () => 3.5 * IN,
    build(p) {
      const g = new THREE.Group();
      const m = cm(p.color, { roughness: 1 });
      const h = 3.5 * IN, w = 4 * IN;
      for (const s of [-1, 1]) {
        const half = rbox(3.98, h, w, 0.25 * IN, m);
        half.position.set(s * 2, h / 2, 0);
        g.add(half);
        const flap = box(0.5, 0.15 * IN, 0.5, M.black);
        flap.position.set(s * 3.85, 0.1 * IN, 0);
        g.add(flap);
      }
      return g;
    },
  },

  inclineMat: {
    name: 'Folding incline mat 48×24×14 (BestMassage)',
    icon: '📐',
    group: 'mine',
    mount: 'floor',
    params: () => ({ top: color('Top', '#f3a6d0'), sides: color('Sides', '#7e4fd1') }),
    footprint: () => ({ w: 4, d: 2 }),
    height: () => 14 * IN,
    build(p) {
      const g = new THREE.Group();
      const L = 4, W = 2, H = 14 * IN;
      const s = new THREE.Shape();
      s.moveTo(-L / 2, 0);
      s.lineTo(L / 2, 0);
      s.lineTo(L / 2, 0.02);
      s.lineTo(-L / 2, H);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: W - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
      geo.translate(0, 0.03, -(W - 0.06) / 2);
      g.add(mesh(geo, cm(p.sides, { roughness: 0.55 })));
      // Pink slope skin.
      const len = Math.hypot(L, H);
      const skin = box(len, 0.01, W, cm(p.top, { roughness: 0.5 }));
      skin.rotation.z = -Math.atan2(H, L);
      skin.position.set(0, H / 2 + 0.045, 0);
      g.add(skin);
      for (const z of [-0.45, 0.45]) {
        const hdl = box(0.02, 0.1, 0.6, M.black);
        hdl.position.set(-L / 2 - 0.03, H * 0.55, z);
        g.add(hdl);
      }
      return g;
    },
  },
};

function lineKinds(p) {
  const rings = RAINBOW.map((c) => ({ t: 'ring', c: c === '#5e35b1' ? '#4fc3f7' : c }));
  const mixed = [{ t: 'wheel', c: '#e53935' }, { t: 'bar', c: '#1e88e5' }, { t: 'bar', c: '#43a047' }, { t: 'wheel', c: '#fdd835' }];
  if (p.set === '2 wheels + 2 bars') return mixed;
  if (p.set === 'all 11') return [mixed[0], mixed[1], ...rings, mixed[2], mixed[3]];
  return rings;
}

// Wooden gym rings: on joist 4 between the rung ladder and the Pikler, low enough (4′) for a 4–5 year old.
const RINGS_X = 0.0625 + 4 * (16 / 12);
const RINGS_Z = 3.5;
const RINGS_ROT = 0;
// Pikler set: out from the back-left corner (the cargo net slopes down into the corner now),
// under the start of the ninja rings so kids can reach them from the top.
const PIKLER = [3.0, 5.5, 0];

/**
 * Where the cargo net's bottom gets tied: the nearest new wall its face points at (the back wall,
 * or a side wall it sits beside), within the net's 8′ length. Null when it hangs free.
 */
function nearestWall(p, ctx, it) {
  if (!it || p.tie === 'hangs free') return null;
  const face = ctx.wallFace || 0;
  const LEN = 8;
  // In line with a side wall, just past its open end: become more of that wall (hangs straight, laced to its end stud).
  const near = (line) => ctx.joistXs.find((j) => Math.abs(j - line) < 0.25);
  for (const [len, line] of [[ctx.leftWallFt, face], [ctx.rightWallFt, ctx.L - face]]) {
    const j = len > 0 && near(line);
    if (j != null && j !== false && Math.abs(it.x - line) < 1.25 && it.z > len + 1 && it.z < len + 3.25)
      return { wall: line === face ? 'left' : 'right', ext: true, x: j, z: len + 2 };
  }
  const opts = [{ wall: 'back', face, dist: it.z - face, dx: 0, dz: -1 }];
  if (ctx.leftWallFt > 0 && it.z <= ctx.leftWallFt + 0.01) opts.push({ wall: 'left', face, dist: it.x - face, dx: -1, dz: 0 });
  if (ctx.rightWallFt > 0 && it.z <= ctx.rightWallFt + 0.01) opts.push({ wall: 'right', face: ctx.L - face, dist: ctx.L - face - it.x, dx: 1, dz: 0 });
  return opts.filter((o) => o.dist > 0.25 && o.dist < LEN).sort((a, b) => a.dist - b.dist)[0] || null;
}

function netTie(p, ctx, it) {
  const best = nearestWall(p, ctx, it);
  if (!best) return null;
  if (best.ext) return { ...best, bottom: Math.max(0, ctx.drop - p.top - 8) };
  // Pulled taut: an 8′ net reaches the wall this far above the mats (never below them).
  best.bottom = Math.max(0, ctx.drop - p.top - Math.sqrt(64 - best.dist * best.dist));
  return best;
}

/** Everything that was bought, laid out in the gym. Positions are in feet (snapped on load). */
const J = (n) => 0.0625 + n * (16 / 12); // joist n from the left (16" o.c., first at ¾")

/**
 * Every piece owned (bought or built), where it sits when a layout doesn't move it.
 * Hidden pieces stay in the item list, ready to show.
 */
const OWNED = {
  holds: ['holdsKit', 10, 0, { width: 20, holds: 100, top: 7.6, rope: 'no' }], // the whole back wall, over the platform too (25 owned + 3 more packs)
  monkeyBars: ['joistBars', J(6) + 8 / 12, 2.25], // all 12 handles, joist 1 → joist 12: Swedish ladder ↔ platform
  rope: ['knotRope', J(7), 3.5], // beside the bars, in front of the holds
  platform: ['platform', 18, 4.0625], // no ladder: reached by the monkey bars (or climbing out of the pit)
  swedish: ['swedishLadder', 0.0625 + 0.2, 2.25, {}, 90], // on the 4′ wall, lined up with the bars
  net: ['cargoNet', 0.0625, 6, {}, 90], // another 4′ of the 4′ wall: on joist 0, laced to the wall's end stud
  pikler: ['piklerSet', 3.75, 5.5], // clear of the net-wall
  rings: ['woodRings', J(4), 4.75, { hang: 4 }], // out past the monkey bars
  cocoon1: ['cocoon', J(4), 8.5, { color: '#1f5fbf' }],
  ropeDisc: ['ropeDisc', J(7), 8.5],
  cocoon2: ['cocoon', J(10), 8.5, { color: '#8fb4e3' }],
  cocoon3: ['cocoon', J(13), 10, { color: '#1f5fbf' }],
  ninjaRings: ['ninjaLine', J(6), 9.75, { set: '7 rings', hang: 5.25 }], // 3′ from joist to grip
  twister: ['twister', J(10), 9.75],
  ninjaBars: ['ninjaLine', J(12) + 8 / 12, 9.75, { set: '2 wheels + 2 bars', hang: 4.25 }],
  beam: ['foamBeam', 7, 11.5],
  incline: ['inclineMat', 16, 11],
  pit: ['foamPit', 13.5, 5.5], // left of the platform: jump off the deck's open side
};
// Built in or screwed to the walls: in every layout.
const FIXED = ['holds', 'monkeyBars', 'rope', 'platform', 'swedish', 'net', 'pit'];

/** Themed layouts for a 4–5 year old. Each turns on a few pieces; the rest stay hidden in the list. */
export const LAYOUTS = {
  loop: {
    name: 'Adventure loop',
    route: 'Beam → incline mat → Swedish ladder → monkey bars to the platform → jump into the foam pit → holds → knotted rope → net wall → Pikler → rings → cocoon',
    show: ['pikler', 'rings', 'cocoon1', 'beam', 'incline'],
    at: {},
  },
  ninja: {
    name: 'Ninja course',
    route: 'Swedish ladder → monkey bars across to the platform → foam pit jump → wheels & bars → twister → ninja rings → incline mat landing → beam',
    show: ['ninjaBars', 'twister', 'ninjaRings', 'beam', 'incline', 'pikler'],
    at: { incline: [2, 10, {}, 90] },
  },
  swings: {
    name: 'Cozy swings',
    route: 'Three cocoons and the rope disc swing in a row, with the Pikler arch as a hideout',
    show: ['cocoon1', 'ropeDisc', 'cocoon2', 'cocoon3', 'pikler'],
    at: { ropeDisc: [J(7), 10], cocoon2: [J(10), 10.25], cocoon3: [J(13), 10.25] }, // row pulled out past the foam pit
  },
  climb: {
    name: 'Climbing mountain',
    route: 'Swedish ladder → monkey bars across the joists → platform → foam pit → holds → knotted rope → net wall, with the rings and Pikler',
    show: ['rings', 'pikler', 'incline'],
    at: { incline: [18, 10.75] },
  },
};

export function layoutItems(id, newId) {
  const L = LAYOUTS[id] || LAYOUTS.loop;
  const shown = new Set([...FIXED, ...L.show]);
  return Object.entries(OWNED).map(([key, [type, x, z, params = {}, rot = 0]]) => {
    const o = L.at[key];
    const [px, pz, pp = params, pr = rot] = o || [x, z, params, rot];
    return { id: newId(), type, x: px, z: pz, rot: pr, params: { ...pp }, hidden: !shown.has(key) };
  });
}

/** The starter layout. */
export function myGearLayout(newId) {
  return layoutItems('loop', newId);
}
