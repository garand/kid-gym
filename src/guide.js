// Step-by-step build guide: the wood walls + plywood, assembled in build order with
// animated parts, callouts and a close-up detail view. Geometry comes from the same room
// model as the planner (room.js / walls.js layout), so stud and backer positions match the plans.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildRoom, setTreeVisible } from './room.js';
import { DEFAULT_ROOM } from './store.js';
import { woodTexture } from './textures.js';

// ---- units --------------------------------------------------------------------
const f = (inch) => inch / 12; // inches -> feet (world units)
const FR = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];
const inch = (ft) => {
  const e = Math.round(ft * 96); // eighths
  const w = Math.floor(e / 8), r = e - w * 8;
  return `${w || !r ? w : ''}${FR[r]}″`;
};
const ftin = (ft) => {
  const e = Math.round(ft * 96), fe = Math.floor(e / 96), r = e - fe * 96, w = Math.floor(r / 8), q = r - w * 8;
  return fe ? `${fe}′-${w}${FR[q]}″` : inch(ft);
};

// ---- renderer / scene ------------------------------------------------------------
const stage = document.getElementById('g-stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.prepend(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'g-labels';
stage.append(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e8ebef');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);
const detailCam = new THREE.PerspectiveCamera(40, 4 / 3, 0.02, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.4;
controls.maxDistance = 60;
scene.add(new THREE.HemisphereLight('#ffffff', '#8d929b', 0.75));
const sun = new THREE.DirectionalLight('#fff5e8', 1.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
scene.add(sun, sun.target);

// ---- the room, minus the walls (we build those piece by piece) ---------------------
const cfg = { ...DEFAULT_ROOM, removedSheets: [], showDims: false, showGrid: false, plywood: true };
const room = buildRoom(cfg);
scene.add(room.group);
for (const name of ['walls', 'plywood', 'mats']) room.group.getObjectByName(name).visible = false;
setTreeVisible(room.dims, false);
room.grid.visible = false;
const ctx = room.ctx;
const { L, H, blockZ: bz } = ctx;
const LY = ctx.sheets.layout;
const info = ctx.sheets;
sun.position.set(L / 2 + 6, 28, ctx.W / 2 + 10);
sun.target.position.set(L / 2, 0, ctx.W / 2);

const T = f(1.5), D4 = f(3.5), D6 = f(5.5);
const b0 = ctx.band.y0, b1 = ctx.band.y1; // no-screw band
const bayX = ctx.drainBay;
const X0 = -D4, X1 = L + D4; // back-wall plate run
const plyT = f(LY.plyT);
const sheetY0 = f(LY.y0), sheetY1 = f(LY.y1);
const lowerXs = LY.back.lower.map(f), upperXs = LY.back.upper.map(f);
const bkLower = LY.back.backersLower.map(([a, b]) => [f(a), f(b)]);
const bkUpper = LY.back.backersUpper.map(([a, b]) => [f(a), f(b)]);
const sides = Object.fromEntries(LY.sides.map((s) => [s.key, { len: f(s.len), studs: s.studs.map(f), edges: s.sheetEdges.map(f) }]));
const backJoists = ctx.allJoistXs.filter((x) => x > X0 + T && x < X1 - T);
const lowerStudLen = b0 - T - 2 * T, upperStudLen = H - 2 * T - (b1 + T), sideStudLen = H - 4 * T;

// ---- materials ------------------------------------------------------------------------
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
const wood = woodTexture();
const M = {
  lumber: std('#dcb983', { map: wood, roughness: 0.85 }),
  treated: std('#a7b583', { map: wood, roughness: 0.85 }),
  tapcon: std('#2f6fd6', { metalness: 0.5, roughness: 0.4 }),
  screw: std('#c9a34e', { metalness: 0.7, roughness: 0.35 }),
  grk: std('#2b2e33', { metalness: 0.6, roughness: 0.4 }),
  steel: std('#a3aab3', { metalness: 0.8, roughness: 0.3 }),
  sealer: std('#5ea8ea', { roughness: 0.95 }),
  foam: std('#f2a93b', { roughness: 0.95 }),
  spacer: std('#7c8593', { roughness: 0.7 }),
  chalk: new THREE.MeshBasicMaterial({ color: '#1d4ed8' }),
  chalkSeam: new THREE.MeshBasicMaterial({ color: '#f08a00' }),
  laser: new THREE.MeshBasicMaterial({ color: '#ef2b2b' }),
  bandFill: new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  keepClear: new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.18, depthWrite: false }),
};
const grain = woodTexture().clone();
grain.center.set(0.5, 0.5);
grain.rotation = Math.PI / 2;
grain.needsUpdate = true;
const plyMats = ['#f6e2b8', '#f2dcae', '#f9e8c4'].map((c) => std(c, { map: grain, roughness: 0.85 }));

// ---- geometry helpers --------------------------------------------------------------------
const geoCache = new Map();
const boxGeo = (w, h, d) => {
  const k = `${w.toFixed(5)},${h.toFixed(5)},${d.toFixed(5)}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
};
/** Box by its min corner + size (feet). */
function box(x, y, z, w, h, d, mat, shadow = true) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x + w / 2, y + h / 2, z + d / 2);
  m.castShadow = m.receiveShadow = shadow;
  return m;
}
const group = (...kids) => {
  const g = new THREE.Group();
  kids.flat().forEach((k) => g.add(k));
  return g;
};
const GAP = f(0.12); // visible joint at splices
/** Plate pieces along x, split at `splices` (inches), on the back wall. */
function backPlate(y, splicesIn, mat, from = X0, to = X1) {
  const cuts = [from, ...splicesIn.map(f), to];
  const g = new THREE.Group();
  for (let i = 0; i < cuts.length - 1; i++) g.add(box(cuts[i] + (i ? GAP / 2 : 0), y, -D6, cuts[i + 1] - cuts[i] - (i ? GAP / 2 : 0) - (i < cuts.length - 2 ? GAP / 2 : 0), T, D6, mat));
  return g;
}
const sideX = (key) => (key === 'left' ? -D4 : L); // min x of a side wall

// Fasteners: instanced heads, each with the direction it is driven from (axis points out of the surface).
const Y = new THREE.Vector3(0, 1, 0);
const headGeos = {
  tapcon: new THREE.CylinderGeometry(f(0.6), f(0.6), f(0.3), 6).translate(0, f(0.15), 0),
  screw: new THREE.CylinderGeometry(f(0.42), f(0.42), f(0.18), 10).translate(0, f(0.09), 0),
  grk: new THREE.CylinderGeometry(f(0.55), f(0.55), f(0.24), 8).translate(0, f(0.12), 0),
};
const shankGeo = new THREE.CylinderGeometry(f(0.16), f(0.16), f(2.4), 6).translate(0, -f(1.2), 0);
function fasteners(points, kind, mat) {
  const head = new THREE.InstancedMesh(headGeos[kind], mat, points.length);
  const q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), mtx = new THREE.Matrix4();
  head.userData.slots = points.map(([x, y, z, ax, ay, az], i) => {
    const axis = new THREE.Vector3(ax, ay, az).normalize();
    q.setFromUnitVectors(Y, axis);
    const pos = new THREE.Vector3(x, y, z);
    mtx.compose(pos, q, s);
    head.setMatrixAt(i, mtx);
    return { inst: head, i, pos, quat: q.clone(), scale: s.clone(), axis };
  });
  head.count = points.length;
  head.frustumCulled = false;
  // Shanks only show while a screw is being driven (they disappear into the wood).
  const shank = new THREE.InstancedMesh(shankGeo, mat, points.length);
  shank.frustumCulled = false;
  head.userData.slots.forEach((sl, i) => shank.setMatrixAt(i, mtx.compose(sl.pos, sl.quat, s)));
  head.userData.shank = shank;
  return group(head, shank);
}
/** Points every `step` along [a, b] keeping `end` from each end. */
const along = (a, b, step, end = 0) => {
  const out = [];
  for (let v = a + end; v <= b - end + 1e-6; v += step) out.push(v);
  if (out.length && b - end - out[out.length - 1] > step * 0.45) out.push(b - end);
  return out;
};

// ---- parts -----------------------------------------------------------------------------------
// part: { obj, slots, from:[dx,dy,dz] | 'drive', spin, scaleFrom:[sx,sy,sz], stagger, dur, hl }
const parts = new Map();
function part(key, obj, opt = {}) {
  obj.visible = false;
  scene.add(obj);
  const slots = [];
  obj.traverse((o) => {
    if (o.userData.slots) slots.push(...o.userData.slots);
  });
  if (!slots.length) {
    for (const c of obj.children) slots.push({ obj: c, pos: c.position.clone(), quat: c.quaternion.clone(), scale: c.scale.clone() });
  }
  if (opt.order) slots.sort(opt.order);
  const p = { key, obj, slots, from: [0, 2.2, 0], dur: 0.7, stagger: 0.06, spread: 2.2, hl: opt.from !== 'drive', ...opt };
  parts.set(key, p);
  return p;
}
const byX = (a, b) => (a.pos?.x ?? 0) - (b.pos?.x ?? 0) || (a.pos?.y ?? 0) - (b.pos?.y ?? 0);
const byY = (a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x;
const byZ = (a, b) => a.pos.z - b.pos.z || a.pos.y - b.pos.y;

// ---- 1. layout marks ----
{
  const line = (x0, z0, x1, z1, mat = M.chalk, w = f(0.3)) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = new THREE.Mesh(boxGeo(len, f(0.06), w), mat);
    m.position.set((x0 + x1) / 2, f(0.04), (z0 + z1) / 2);
    m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    return m;
  };
  part('chalk', group(
    line(X0 - 0.5, bz + f(0.75), X1 + 0.5, bz + f(0.75)),
    line(X0 - 0.5, 0, X1 + 0.5, 0),
    line(0, 0, 0, sides.left.len + 0.4), line(-D4, 0, -D4, sides.left.len + 0.4),
    line(L, 0, L, sides.right.len + 0.4), line(L + D4, 0, L + D4, sides.right.len + 0.4),
  ), { from: [0, 0, 0], scaleFrom: [0, 1, 1], stagger: 0.25, dur: 0.6, hl: false });
  const seams = new Set(LY.backSheetEdges.slice(1, -1).flatMap((e) => [f(e) - T / 2, f(e) + T / 2].map((v) => v.toFixed(3))));
  const ticks = [];
  for (const x of lowerXs) {
    const mat = seams.has(x.toFixed(3)) ? M.chalkSeam : M.chalk;
    ticks.push(box(x - f(0.12), 0.002, bz + f(0.3), f(0.24), f(0.07), f(8), mat, false));
    ticks.push(box(x - f(0.12), f(2), bz + 0.002, f(0.24), f(24), f(0.05), mat, false));
  }
  part('studMarks', group(ticks), { from: [0, 0, 0], scaleFrom: [1, 0, 1], order: byX, stagger: 0.03, dur: 0.35, hl: false });
  const lasers = [];
  for (const yIn of [3, 65.625, b0 * 12, b1 * 12, 80.125, 98]) lasers.push(box(X0 - 0.3, f(yIn) - f(0.12), bz + 0.003, X1 - X0 + 0.6, f(0.24), f(0.05), M.laser, false));
  const bandFill = box(X0, b0, bz + 0.004, X1 - X0, b1 - b0, f(0.05), M.bandFill, false);
  const bayFill = box(0, b1, bz + 0.004, bayX, H - 2 * T - b1, f(0.05), M.bandFill, false);
  part('lasers', group(...lasers, bandFill, bayFill), { from: [0, 0, 0], scaleFrom: [0, 1, 1], order: byY, stagger: 0.12, dur: 0.5, hl: false });
  part('keepClear', group(
    box(X0, H - 2 * T, bz, X1 - X0, 2 * T, -bz, M.keepClear, false),
    box(-D4, H - 2 * T, 0, D4, 2 * T, sides.left.len, M.keepClear, false),
    box(L, H - 2 * T, 0, D4, 2 * T, sides.right.len, M.keepClear, false),
  ), { from: [0, 0, 0], scaleFrom: [1, 0.01, 1], stagger: 0.15, hl: false });
}

// ---- 2. bottom plates ----
part('sealer', group(box(X0, 0, -D6, X1 - X0, f(0.12), D6, M.sealer)), { from: [0, 0, 0], scaleFrom: [0, 1, 1], dur: 1 });
part('bp1', backPlate(f(0.12), [96, 192], M.treated), { stagger: 0.3 });
const slabTapcons = [];
for (const [a, b] of [[X0, f(96)], [f(96), f(192)], [f(192), X1]]) for (const x of along(a, b, f(24), f(6))) slabTapcons.push([x, T + f(0.12), -D6 / 2, 0, 1, 0]);
part('bp1Tapcons', fasteners(slabTapcons, 'tapcon', M.tapcon), { from: 'drive', order: byX });
part('bp2', backPlate(T + f(0.12), [48, 144], M.lumber), { stagger: 0.3 });
const bp2Screws = along(X0, X1, f(12), f(4)).map((x, i) => [x, 2 * T + f(0.12), i % 2 ? -D6 + f(1.4) : -f(1.4), 0, 1, 0]);
part('bp2Screws', fasteners(bp2Screws, 'screw', M.screw), { from: 'drive', order: byX });

// ---- 3/6. backers ----
function backers(ranges, y0, y1, layer) {
  return group(ranges.map(([a, b]) => box(a, y0, bz + layer * T, b - a, y1 - y0, T, M.treated)));
}
function backerTapcons(ranges, y0, y1) {
  const pts = [];
  for (const [a] of ranges) along(y0, y1, f(8), f(4)).forEach((y, i) => pts.push([a + (i % 2 ? f(2.5) : f(1)), y, bz + T, 0, 0, 1]));
  return pts;
}
function backerScrews(ranges, y0, y1) {
  const pts = [];
  for (const [a] of ranges) along(y0 + f(4), y1 - f(4), f(8), f(4)).forEach((y, i) => pts.push([a + (i % 2 ? f(1) : f(2.5)), y, bz + 2 * T, 0, 0, 1]));
  return pts;
}
const LB = [2 * T + f(0.12), b0 - T], UB = [b1 + T, H - 2 * T];
part('bkL1', backers(bkLower, ...LB, 0), { from: [0, 0, 3], order: byX });
part('bkL1Tapcons', fasteners(backerTapcons(bkLower, ...LB), 'tapcon', M.tapcon), { from: 'drive', order: byX, spread: 2.6 });
part('bkL2', backers(bkLower, ...LB, 1), { from: [0, 0, 3], order: byX });
part('bkL2Screws', fasteners(backerScrews(bkLower, ...LB), 'screw', M.screw), { from: 'drive', order: byX, spread: 2.6 });
part('bkU1', backers(bkUpper, ...UB, 0), { from: [0, 0, 3], order: byX });
part('bkU1Tapcons', fasteners(backerTapcons(bkUpper, ...UB), 'tapcon', M.tapcon), { from: 'drive', order: byX });
part('bkU2', backers(bkUpper, ...UB, 1), { from: [0, 0, 3], order: byX });
part('bkU2Screws', fasteners(backerScrews(bkUpper, ...UB), 'screw', M.screw), { from: 'drive', order: byX });

// ---- 4/6. studs ----
const studs = (xs, y0, y1) => group(xs.map((x) => box(x - T / 2, y0, -D6, T, y1 - y0, D6, M.lumber)));
// A stud is "backed" when a backer sits against one of its faces. Doubled pairs share ONE backer:
// the backed stud goes up and is screwed first (its screws go in from the face the partner will
// cover), then the partner is screwed to it from its own open face. End studs go in last too,
// because they sit 2" from the stud whose screw face they'd block.
const hasBacker = (x, ranges) => ranges.some(([a, b]) => Math.abs(a - (x + T / 2)) < f(0.2) || Math.abs(b - (x - T / 2)) < f(0.2));
const splitStuds = (xs, ranges) => ({ first: xs.filter((x) => hasBacker(x, ranges)), late: xs.filter((x) => !hasBacker(x, ranges)) });
const lowSplit = splitStuds(lowerXs, bkLower), upSplit = splitStuds(upperXs, bkUpper);
function partnerScrews(late, backed, y0, y1) {
  const pts = [];
  for (const x of late) {
    const twin = backed.find((o) => Math.abs(Math.abs(o - x) - T) < f(0.05));
    if (twin === undefined) continue; // end stud: held by the plates
    const ax = Math.sign(twin - x), face = x - ax * T / 2;
    along(y0, y1, f(8), f(4)).forEach((y, i) => pts.push([face, y, -D6 / 2 + (i % 2 ? f(1.25) : -f(1.25)), ax, 0, 0]));
  }
  return pts;
}
part('lowStuds', studs(lowSplit.first, 2 * T + f(0.12), b0 - T), { from: [0, 0, 3.5], order: byX });
part('lowPartners', studs(lowSplit.late, 2 * T + f(0.12), b0 - T), { from: [0, 0, 3.5], order: byX });
part('upStuds', studs(upSplit.first, b1 + T, H - 2 * T), { from: [0, 0, 3.5], order: byX });
part('upPartners', studs(upSplit.late, b1 + T, H - 2 * T), { from: [0, 0, 3.5], order: byX });
/** Stud → backer screws: through the stud's side into its backer, 2 staggered rows. */
function studBackerScrews(xs, ranges, y0, y1) {
  const pts = [];
  for (const x of xs) {
    const right = ranges.find(([a]) => Math.abs(a - (x + T / 2)) < f(0.2));
    const left = ranges.find(([, b]) => Math.abs(b - (x - T / 2)) < f(0.2));
    if (!right && !left) continue;
    const face = right ? x - T / 2 : x + T / 2, ax = right ? -1 : 1;
    along(y0, y1, f(8), f(4)).forEach((y, i) => pts.push([face, y, bz + (i % 2 ? f(2.5) : f(1.25)), ax, 0, 0]));
  }
  return pts;
}
part('lowStudScrews', fasteners(studBackerScrews(lowerXs, bkLower, ...LB), 'screw', M.screw), { from: 'drive', order: byX, spread: 2.6 });
part('upStudScrews', fasteners(studBackerScrews(upperXs, bkUpper, ...UB), 'screw', M.screw), { from: 'drive', order: byX });
part('lowPartnerScrews', fasteners(partnerScrews(lowSplit.late, lowSplit.first, ...LB), 'screw', M.screw), { from: 'drive', order: byX });
part('upPartnerScrews', fasteners(partnerScrews(upSplit.late, upSplit.first, ...UB), 'screw', M.screw), { from: 'drive', order: byX });
part('lowTop', backPlate(b0 - T, [96, 192], M.lumber), { stagger: 0.3 });
part('lowTopScrews', fasteners(lowerXs.flatMap((x) => [[x, b0, -D6 / 2 - f(1.2), 0, 1, 0], [x, b0, -D6 / 2 + f(1.2), 0, 1, 0]]), 'screw', M.screw), { from: 'drive', order: byX });

// ---- 5. double top plate + joist ties ----
const topPlate = () => group(backPlate(H - 2 * T, [96, 192], M.lumber), backPlate(H - T, [48, 144], M.lumber));
const staged = new THREE.Vector3(0, -(H - 2 * T) + 0.002, 1.2 + D6 / 2);
{
  const assy = topPlate();
  assy.position.copy(staged);
  part('topAssy', group(assy), { from: [0, 2, 0], hl: true });
  const pts = along(X0, X1, f(12), f(4)).map((x, i) => [x, H + staged.y, i % 2 ? -D6 + f(1.4) + staged.z : -f(1.4) + staged.z, 0, 1, 0]);
  part('topAssyScrews', fasteners(pts, 'screw', M.screw), { from: 'drive', order: byX });
}
part('topPlate', group(topPlate()), { from: [-staged.x, -staged.y, -staged.z], stagger: 0, dur: 2.2 });
part('grk', fasteners(backJoists.flatMap((x) => [[x, H - 2 * T, -D6 / 2 - f(1.25), 0, -1, 0], [x, H - 2 * T, -D6 / 2 + f(1.25), 0, -1, 0]]), 'grk', M.grk), { from: 'drive', order: byX });
{
  const clips = backJoists.map((x) => {
    const sx = x + ctx.jw / 2;
    return group(
      box(sx, H, -f(1.6), f(0.07), f(2.6), f(1.6), M.steel),
      box(sx, H - f(2.6), 0, f(1.5), f(2.6), f(0.07), M.steel),
    );
  });
  part('a35', group(clips), { from: [0, 0, 1.5], order: byX });
}

// ---- 6. upper bottom plate ----
part('upBot', backPlate(b1, [48, 144], M.lumber, bayX), { from: [0, -1.4, 0], stagger: 0.3 });
part('upBotScrews', fasteners(upperXs.flatMap((x) => [[x, b1, -D6 / 2 - f(1.2), 0, -1, 0], [x, b1, -D6 / 2 + f(1.2), 0, -1, 0]]), 'screw', M.screw), { from: 'drive', order: byX });

// ---- 7. side walls ----
{
  const ladder = [], ladderGrk = [], tops = [], sealers = [], bot1 = [], bot2 = [], sTap = [], sStuds = { left: [], right: [] }, ties = [];
  for (const key of ['left', 'right']) {
    const s = sides[key], x0 = sideX(key), xc = x0 + D4 / 2;
    const xa = Math.max(...ctx.allJoistXs.filter((x) => x <= xc)), xb = Math.min(...ctx.allJoistXs.filter((x) => x > xc));
    const a = xa + ctx.jw / 2, b = xb - ctx.jw / 2;
    for (let z = T / 2 + 0.25; z <= s.len - T / 2 + 1e-6; z += 2) {
      const zz = Math.min(z, s.len - D4 / 2);
      ladder.push(box(a, H, zz - D4 / 2, b - a, T, D4, M.lumber));
      ladderGrk.push([xc, H - 2 * T, zz - f(0.8), 0, -1, 0], [xc, H - 2 * T, zz + f(0.8), 0, -1, 0]);
    }
    tops.push(box(x0, H - 2 * T, 0, D4, T, s.len, M.lumber), box(x0, H - T, 0, D4, T, s.len, M.lumber));
    sealers.push(box(x0, 0, 0, D4, f(0.12), s.len, M.sealer));
    bot1.push(box(x0, f(0.12), 0, D4, T, s.len, M.treated));
    bot2.push(box(x0, T + f(0.12), 0, D4, T, s.len, M.lumber));
    for (const z of along(0, s.len, f(24), f(6))) sTap.push([xc, T + f(0.12), z, 0, 1, 0]);
    for (const z of s.studs) sStuds[key].push(box(x0, 2 * T + f(0.12), z - T / 2, D4, sideStudLen - f(0.12), T, M.lumber));
    for (const y of [1.3, 3.2, 4.9, 7.4]) ties.push([xc, y, s.studs[0] + T / 2, 0, 0, 1]);
  }
  part('ladder', group(ladder), { from: [0, -1.6, 0], order: byX });
  part('sideTop', group(tops), { from: [0, -2.5, 0], stagger: 0.25 });
  part('ladderGrk', fasteners(ladderGrk, 'grk', M.grk), { from: 'drive', order: byX });
  part('sideSealer', group(sealers), { from: [0, 0, 0], scaleFrom: [1, 1, 0], dur: 0.8 });
  part('sideBot1', group(bot1), { stagger: 0.25 });
  part('sideTapcons', fasteners(sTap, 'tapcon', M.tapcon), { from: 'drive', order: byZ });
  part('sideBot2', group(bot2), { stagger: 0.25 });
  part('sideStudsL', group(sStuds.left), { from: [2.5, 0, 0], order: byZ });
  part('sideStudsR', group(sStuds.right), { from: [-2.5, 0, 0], order: byZ });
  part('sideTies', fasteners(ties, 'screw', M.screw), { from: 'drive', order: byY });
}

// ---- 8. fireblock ----
part('foam', group(
  box(X0, H - 2 * T - f(1.2), bz, X1 - X0, f(1.2), f(0.75), M.foam),
  box(f(84) - f(0.75), 2 * T, bz, f(1.5), H - 4 * T, f(0.75), M.foam),
  box(f(168) - f(0.75), 2 * T, bz, f(1.5), H - 4 * T, f(0.75), M.foam),
), { from: [0, 0, 0], scaleFrom: [0.02, 1, 1], stagger: 0.3, dur: 0.9, hl: false });

// ---- 9. plywood ----
const SEAM = f(1 / 16);
const sheetScrews = (a, b, studXs, axisOut, toWorld) => {
  // a..b = sheet extent along the wall; studXs = stud centers along that wall
  const pts = [];
  const lo = a + f(0.375), hi = b - f(0.375);
  for (const c of studXs) {
    if (c < a - f(0.2) || c > b + f(0.2)) continue;
    const edge = Math.abs(c - a) < f(1) ? lo : Math.abs(c - b) < f(1) ? hi : c;
    if (edge < lo - 1e-6 || edge > hi + 1e-6) continue;
    const step = edge === c ? f(8) : f(6);
    pts.push(...along(sheetY0 + f(2.5), sheetY1 - f(2.5), step).filter((y) => y < b0 - f(0.4) || y > b1 + f(0.4)).map((y) => [edge, y]));
  }
  return pts.map(([u, y]) => toWorld(u, y));
};
const backStudsAll = [...new Set([...lowerXs, ...upperXs].map((v) => v.toFixed(4)))].map(Number);
const backSheets = [];
{
  const edges = LY.backSheetEdges.map(f);
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i], b = edges[i + 1];
    const sheet = box(a + SEAM, sheetY0, 0, b - a - 2 * SEAM, sheetY1 - sheetY0, plyT, plyMats[i % 3]);
    const pts = sheetScrews(a, b, backStudsAll, 1, (u, y) => [u, y, plyT, 0, 0, 1])
      .filter(([x, y]) => !(x < bayX && y > b1)); // drain bay: no framing, no screws
    // Screw rows along the plates on each side of the band.
    for (const y of [b0 - T / 2, b1 + T / 2]) for (const x of along(a + f(4), b - f(4), f(8))) if (!(y > b1 && x < bayX)) pts.push([x, y, plyT, 0, 0, 1]);
    const k = `ply${i + 1}`;
    part(k, group(sheet), { from: [0, 0, 3.2], dur: 1.1, stagger: 0 });
    part(`${k}Screws`, fasteners(pts, 'screw', M.screw), { from: 'drive', order: byY, spread: 1.6 });
    backSheets.push({ k, a, b, n: pts.length });
  }
}
const sideSheets = [];
for (const key of ['left', 'right']) {
  const s = sides[key];
  for (let i = 0; i < s.edges.length - 1; i++) {
    const a = s.edges[i], b = s.edges[i + 1];
    const x = key === 'left' ? 0 : L - plyT;
    const out = key === 'left' ? 1 : -1;
    const face = key === 'left' ? plyT : L - plyT;
    const sheet = box(x, sheetY0, a + SEAM, plyT, sheetY1 - sheetY0, b - a - 2 * SEAM, plyMats[(i + 1) % 3]);
    const pts = sheetScrews(a, b, s.studs, out, (u, y) => [face, y, u, out, 0, 0]);
    for (const y of [sheetY0 + f(1), sheetY1 - f(1)]) for (const z of along(a + f(4), b - f(4), f(8))) pts.push([face, y, z, out, 0, 0]);
    const k = `ply-${key}-${i + 1}`;
    part(k, group(sheet), { from: [out * 3, 0, 0], dur: 1.1, stagger: 0 });
    part(`${k}Screws`, fasteners(pts, 'screw', M.screw), { from: 'drive', order: byY, spread: 1.4 });
    sideSheets.push({ k, key, a, b, n: pts.length });
  }
}
{
  const sp = [];
  for (const e of LY.backSheetEdges.slice(0, -1).map(f)) for (const dx of [f(8), f(40)]) sp.push(box(e + dx, 0, f(0.2), f(3.5), sheetY0, f(1.5), M.spacer));
  for (const key of ['left', 'right']) for (const z of [1, 3, 5, 7].filter((z) => z < sides[key].len)) sp.push(box(key === 'left' ? f(0.2) : L - f(1.7), 0, z, f(1.5), sheetY0, f(3.5), M.spacer));
  part('spacers', group(sp), { from: [0, 1.2, 0], order: byX, hl: false });
}
part('bandFace', group(
  box(0, b0, plyT + 0.003, L, b1 - b0, f(0.04), M.bandFill, false),
  box(0, b1, plyT + 0.003, bayX, H - 2 * T - b1, f(0.04), M.bandFill, false),
), { from: [0, 0, 0], scaleFrom: [0, 1, 1], hl: false, stagger: 0.3 });

// ---- counts used in the text ----
const N = {
  lowStuds: lowerXs.length, upStuds: upperXs.length, lowFirst: lowSplit.first.length, lowLate: lowSplit.late.length, upFirst: upSplit.first.length, upLate: upSplit.late.length,
  lowPartnerScr: parts.get('lowPartnerScrews').slots.length, upPartnerScr: parts.get('upPartnerScrews').slots.length, bkL: bkLower.length, bkU: bkUpper.length,
  slabTap: slabTapcons.length, bkLTap: parts.get('bkL1Tapcons').slots.length, bkUTap: parts.get('bkU1Tapcons').slots.length,
  bkLScr: parts.get('bkL2Screws').slots.length, bkUScr: parts.get('bkU2Screws').slots.length,
  lowStudScr: parts.get('lowStudScrews').slots.length, upStudScr: parts.get('upStudScrews').slots.length,
  joists: backJoists.length, ladder: parts.get('ladder').slots.length, sideStuds: parts.get('sideStudsL').slots.length + parts.get('sideStudsR').slots.length, sideStudsL: parts.get('sideStudsL').slots.length, sideStudsR: parts.get('sideStudsR').slots.length,
  sideTap: parts.get('sideTapcons').slots.length, plyScrews: [...backSheets, ...sideSheets].reduce((n, s) => n + s.n, 0),
};

// ---- steps -------------------------------------------------------------------------------------
// cam/detail: [pos, target]. add/remove: part keys. c: callouts [text, [x,y,z], cls]. dims: [[a],[b],text].
const V = {
  overview: [[10, 6.2, 17.5], [10, 3.6, 0]],
  wide: [[10, 5.8, 19.5], [10, 3.8, 2]],
  base: [[6, 3.4, 9], [6, 0.4, -0.3]],
  lowerL: [[5, 4.5, 9.5], [5.5, 2.8, -0.3]],
  lowerWide: [[10, 5.2, 14], [10, 3.2, -0.3]],
  upper: [[7, 5.6, 9], [7.5, 7.0, -0.3]],
  joist: [[6, 5.2, 5.5], [6.6, 8.1, -0.2]],
  floorAssy: [[10, 4.5, 11], [10, 0.5, 0.8]],
  leftWall: [[7.5, 5, 11], [0.4, 4, 3.4]],
  rightWall: [[12.5, 5, 11], [19.6, 4, 3.4]],
  ceilingL: [[3.6, 5.0, 6.2], [-0.6, 8.2, 2.0]],
  sheetsL: [[6, 4.4, 13], [6, 4.1, 0]],
  sheetsR: [[14, 4.4, 13], [14, 4.1, 0]],
  sides: [[10, 5.0, 11.6], [10, 4.0, 1.5], 76],
};
const D = {
  corner: [[1.25, 1.5, 1.8], [0.15, 0, -0.25]],
  slabTap: [[3.05, 0.85, 1.05], [2.85, 0.1, -0.25]],
  backer: [[2.05, 3.1, 1.35], [1.55, 2.6, -0.4]],
  section: [[1.5, 6.3, 0.35], [1.48, 5.45, -0.32]],
  studScrew: [[0.9, 2.4, 1.6], [1.3, 2.1, -0.35]],
  pair: [[4.75, 2.5, 1.25], [4.0, 2.2, -0.3]],
  splice: [[8.6, 6.3, 1.5], [8, 5.5, -0.25]],
  joistTie: [[6.05, 7.55, 1.25], [5.45, 8.35, -0.22]],
  upperBot: [[2.2, 6.0, 1.5], [1.7, 6.7, -0.25]],
  ladder: [[0.9, 7.2, 2.6], [-0.15, 8.4, 1.4]],
  sideBase: [[1.4, 0.9, 2.0], [-0.15, 0.15, 1.2]],
  tie: [[0.9, 1.6, 1.6], [-0.15, 1.3, 0.05]],
  sheetEdge: [[4.6, 3.0, 1.3], [4.0, 2.8, 0.05]],
  sheetBottom: [[2.2, 0.9, 1.6], [1.8, 0.2, 0]],
  bay: [[0.9, 7.4, 3.2], [0.8, 7.2, 0]],
};
const yLaser = (yIn, text, cls) => [text, [X1 + 0.15, f(yIn), bz + 0.02], cls];

const CHAPTERS = [
  {
    title: 'Layout', time: '½ day',
    tools: ['Chalk line', 'Laser level', 'Tape measure', 'Carpenter\'s pencil', 'Framing square'],
    steps: [
      {
        t: 'Before you start', cam: V.overview,
        d: `<p>This is the empty room: block wall, sewer line, joists overhead. Check the numbers the walls depend on:</p>
<ul><li>Floor to joists: <b>101″</b></li><li>Sewer pipe front: <b>6″</b> off the block</li><li>Cleanout plug face: behind <b>6¼″</b> from the block</li></ul>`,
        warn: 'Move the gas line, wiring and anything else hanging under the joists <b>off the top-plate lines</b> before framing. The red zones show where the top plates go.',
        add: ['keepClear'],
        c: [['Top-plate line: keep clear', [10, H - 0.35, 0.2], 'bad'], ['Sewer · 6″ off block', [14, 6.6, 0.3], 'muted']],
        dims: [[[X1 + 0.6, 0, 0.3], [X1 + 0.6, H, 0.3], '101″ to joists']],
      },
      {
        t: 'Snap the floor lines', cam: V.base, detail: [...D.corner, 'Lines at ¾″ and 6¼″ off the block'],
        d: `<p>Snap two lines along the block:</p>
<ol><li><b>¾″</b> off the block: back edge of the 2x6 framing.</li><li><b>6¼″</b> off the block: back of the plywood.</li></ol>
<p>Then snap the side-wall lines, square to the block: the inside faces are <b>20′-0″</b> apart, with a 3½″ wall behind each line.</p>`,
        remove: ['keepClear'], add: ['chalk'],
        c: [['¾″ · back of 2x6s', [2.2, 0.05, bz + f(0.75)], 'new'], ['6¼″ · back of plywood', [5.2, 0.05, 0.02], 'new']],
      },
      {
        t: 'Mark every stud', cam: V.lowerWide,
        d: `<p>From the <b>inside left corner</b>, mark stud centers <b>16″ on center</b> on the slab and up the block.</p>
<p>The <span style="color:#d97706;font-weight:700">orange</span> marks are the doubled studs at <b>48″, 96″, 144″ and 192″</b>. Every plywood seam lands on one of those pairs, and so does every plate splice.</p>`,
        add: ['studMarks'],
        c: [['16″ o.c. from the inside corner', [2.6, 2.3, bz + 0.05], 'new'], ['Doubled seam studs', [f(96), 2.3, bz + 0.05], 'new']],
      },
      {
        t: 'Laser the heights onto the block', cam: V.lowerWide,
        d: `<p>Mark these heights from the slab, full length:</p>
<ul><li><b>3″</b> top of the double bottom plate</li><li><b>65⅝″</b> top of the lower backers</li><li><b>67⅛″ to 78⅝″</b>: the <b>no-screw band</b></li><li><b>80⅛″</b> bottom of the upper backers</li><li><b>98″</b> underside of the top plates</li></ul>
<p>Mark the <b>drain bay</b> (left ${inch(bayX)}, above the band) and every mortar joint near a backer.</p>`,
        warn: 'Nothing (framing, screws, holds) ever goes in the red band or the drain bay. The sewer and sink drain are right behind it.',
        add: ['lasers'],
        c: [yLaser(3, '3″'), yLaser(65.625, '65⅝″'), yLaser((b0 + b1) * 6, 'No-screw band 67⅛″–78⅝″', 'bad'), yLaser(80.125, '80⅛″'), yLaser(98, '98″'), ['Drain bay', [bayX / 2, 7.6, bz + 0.05], 'bad']],
      },
    ],
  },
  {
    title: 'Bottom plates', time: '½ day',
    tools: ['Rotary hammer + 3/16″ bit', 'Shop vac', 'Impact driver', '5/16″ nut driver', 'Miter or circular saw'],
    steps: [
      {
        t: 'Sill sealer', cam: V.base,
        d: '<p>Roll the foam sill sealer down the back line, between the ¾″ line and 6¼″, the full 20′-7″.</p>',
        add: ['sealer'], need: [['1 roll', 'Foam sill sealer 5½″']],
        c: [['Sill sealer', [6, 0.1, -D6 / 2], 'new']],
      },
      {
        t: 'Treated bottom plate', cam: V.base,
        d: `<p>Cut the treated 2x6 into three pieces and lay them on the sealer, back edge on the ¾″ line.</p>
<p>Splices at <b>96″</b> and <b>192″</b>, each centered on a doubled stud mark.</p>`,
        add: ['bp1'],
        need: [['2', 'Treated 2x6 × 10′ → 8′-3½″, 8′-0″'], ['1', 'Treated 2x6 × 8′ → 4′-3½″']],
        c: [['Splice @ 96″', [f(96), 0.35, 0.05], 'new'], ['Splice @ 192″', [f(192), 0.35, 0.05], 'new'], ['8′-3½″', [3.8, 0.35, 0.05]], ['8′-0″', [12, 0.35, 0.05]], ['4′-3½″', [18, 0.35, 0.05]]],
      },
      {
        t: 'Tapcon it to the slab', cam: V.base, detail: [...D.slabTap, '¼″ × 3¾″ Tapcon, 24″ o.c.'],
        d: `<ol><li>Drill 3/16″ through the plate into the slab, <b>24″ o.c.</b> and <b>6″ from each end</b> of every piece.</li><li>Vacuum each hole.</li><li>Drive <b>¼″ × 3¾″ hex Tapcons</b> snug. Don't over-torque.</li></ol>`,
        add: ['bp1Tapcons'], need: [[N.slabTap, '¼″ × 3¾″ hex Tapcons']],
        c: [['24″ o.c. · 6″ from ends', [2, 0.4, 0.1], 'new']],
      },
      {
        t: 'Second bottom plate', cam: V.base,
        d: `<p>Lay the untreated 2x6 on top with splices at <b>48″</b> and <b>144″</b>, so they're 48″ from the splices below.</p>
<p>Screw it down with <b>#9 × 3″</b> every 12″, staggered.</p>`,
        add: ['bp2', 'bp2Screws'],
        need: [['2', '2x6 × 10′ → 8′-0″, 8′-3½″'], ['1', '93″ precut → 4′-3½″'], [parts.get('bp2Screws').slots.length, '#9 × 3″ screws']],
        c: [['Splice @ 48″', [f(48), 0.45, 0.05], 'new'], ['Splice @ 144″', [f(144), 0.45, 0.05], 'new']],
      },
    ],
  },
  {
    title: 'Lower backers', time: '1 day',
    tools: ['Rotary hammer + 3/16″ bit', 'Shop vac', 'Impact driver', '5/16″ nut driver', 'Miter saw'],
    steps: [
      {
        t: 'Backer layer 1', cam: V.lowerL, detail: [...D.backer, 'Flat on the block, beside the stud mark'],
        d: `<p>Cut <b>${N.bkL * 2}</b> treated 2x4s at <b>${inch(LB[1] - LB[0] + f(0.12))}</b> (2 per backer). Hold layer 1 <b>flat on the block</b> beside each stud mark: bottom on the 2nd plate, top at 65⅝″.</p>
<p>Each backer sits on the side of its stud shown here. Each doubled seam pair gets <b>one</b> backer, on the outside of its first stud: the partner screws to its twin.</p>`,
        add: ['bkL1'], need: [[N.bkL * 2, `Treated 2x4 pieces at ${inch(LB[1] - LB[0] + f(0.12))} (from 2x4 × 8′)`]],
        c: [[`${N.bkL} backers`, [5, 3.2, bz + T], 'new']],
      },
      {
        t: 'Tapcon layer 1 to the block', cam: V.lowerL, detail: [...D.backer, 'Every 8″, alternating 1″ / 2½″ from the edge'],
        d: `<ol><li>Drill through the wood and <b>1¾″ into the block</b>, every <b>8″</b>, alternating 1″ and 2½″ from the backer's edge.</li><li>Vacuum. Drive <b>¼″ × 3¼″ hex Tapcons</b> snug.</li><li>If one spins, move 2″ and redrill.</li></ol>`,
        warn: 'Drill into the block face, not the mortar joints, and stay 1″ or more from them.',
        add: ['bkL1Tapcons'], need: [[N.bkLTap, '¼″ × 3¼″ hex Tapcons']],
      },
      {
        t: 'Backer layer 2', cam: V.lowerL, detail: [...D.backer, 'Layer 2 screwed between the Tapcons'],
        d: '<p>Set layer 2 on layer 1 and screw it down with <b>#9 × 3″</b> every 8″, between the Tapcons.</p>',
        add: ['bkL2', 'bkL2Screws'], need: [[N.bkLScr, '#9 × 3″ screws']],
      },
    ],
  },
  {
    title: 'Lower wall', time: '1 day',
    tools: ['Impact driver', 'Miter saw', '4′ level', 'Clamps'],
    steps: [
      {
        t: 'Stand the backed studs', cam: V.lowerL, detail: [...D.section, 'Stud beside its backer · 2¼″ overlap · ¾″ off the block'],
        d: `<p>Cut all <b>${N.lowStuds}</b> lower studs at <b>${inch(lowerStudLen)}</b> from 2x6 × 93″ (keep each offcut: it becomes an upper stud).</p>
<p>Stand the <b>${N.lowFirst}</b> studs that have a backer beside them, back face on the <b>¾″</b> line, plumb. Leave the other ${N.lowLate} (the second stud of each seam pair and the two end studs) for step 3.</p>`,
        add: ['lowStuds'], need: [[N.lowFirst, `2x6 studs at ${inch(lowerStudLen)}`]],
        dims: [[[0.75, 2 * T + f(0.12), 0.25], [0.75, b0 - T, 0.25], inch(lowerStudLen)]],
        c: [['Seam: first stud only', [f(48), 3.4, 0.1], 'new']],
      },
      {
        t: 'Screw studs to the backers', cam: V.lowerL, detail: [...D.studScrew, '2 rows (1¼″ and 2½″ off the block), 8″ apart'],
        d: `<p>Screw through the <b>side of each stud</b> into its backer with <b>#9 × 3″</b>: two rows, 1¼″ and 2½″ from the block, 8″ apart, staggered. You drive from the stud's open face, the side away from the backer.</p>`,
        warn: 'At each seam this open face is where the partner stud goes. Finish these screws before the partner goes in: once it\'s there you can\'t reach them.',
        add: ['lowStudScrews'], need: [[N.lowStudScr, '#9 × 3″ screws']],
      },
      {
        t: 'Partner studs', cam: V.lowerL, detail: [...D.pair, 'Partner screwed to its twin from its open side'],
        d: `<p>Now set the <b>${N.lowLate}</b> remaining studs: the second stud at each seam pair, tight against its twin, and the two end studs behind the side walls.</p>
<p>Screw each seam partner into its twin with <b>#9 × 3″</b> from its own open face: two rows, 8″ apart, staggered. The twin carries it to the backer. The end studs are held by the plates.</p>`,
        add: ['lowPartners', 'lowPartnerScrews'], need: [[N.lowLate, `2x6 studs at ${inch(lowerStudLen)}`], [N.lowPartnerScr, '#9 × 3″ screws']],
        c: [['Seam pair: one backer', [f(48), 3.4, 0.1], 'new']],
      },
      {
        t: 'Lower top plate', cam: V.lowerWide, detail: [...D.splice, 'Splice lands between the doubled studs'],
        d: `<p>Set the single 2x6 top plate on the studs, <b>top at 67⅛″</b>. Splices at <b>96″</b> and <b>192″</b>.</p>
<p>Screw down into every stud (2 per stud) and into the top of each backer.</p>`,
        add: ['lowTop', 'lowTopScrews'],
        need: [['2', '2x6 × 10′ → 8′-3½″, 8′-0″'], ['1', '93″ precut → 4′-3½″'], [parts.get('lowTopScrews').slots.length, '#9 × 3″ screws']],
        c: [['Top at 67⅛″', [3, b0 + 0.15, 0.05], 'new'], ['Splice @ 96″', [f(96), b0 + 0.15, 0.05]], ['Splice @ 192″', [f(192), b0 + 0.15, 0.05]]],
        check: 'Plumb, straight, and <b>6¼″</b> from the block to the front of every stud.',
      },
    ],
  },
  {
    title: 'Top plates & joist ties', time: '½ day',
    tools: ['Impact driver', 'Laser or plumb bob', 'A helper (or two)', 'Step ladders'],
    steps: [
      {
        t: 'Assemble the double top plate on the floor', cam: V.floorAssy,
        d: `<p>Lay out both layers on the floor in front of the wall:</p>
<ul><li>Lower layer splices at <b>96″ / 192″</b></li><li>Upper layer splices at <b>48″ / 144″</b></li></ul>
<p>Screw the layers together with <b>#9 × 3″</b> every 12″, staggered.</p>`,
        add: ['topAssy', 'topAssyScrews'],
        need: [['4', '2x6 × 10′'], ['2', '93″ precuts → 4′-3½″'], [parts.get('topAssyScrews').slots.length, '#9 × 3″ screws']],
      },
      {
        t: 'Lift it tight to the joists', cam: V.overview,
        d: '<p>With helpers, lift the assembled plate <b>tight to the joists</b>. Line it up over the bottom plate with a laser or plumb bob: back edge ¾″ off the block.</p>',
        remove: ['topAssy', 'topAssyScrews'], instant: true, add: ['topPlate'],
        c: [['Double top plate · tight to joists', [10, H - 0.4, 0.1], 'new']],
      },
      {
        t: 'Tie it to every joist', cam: V.joist, detail: [...D.joistTie, '2 GRK ¼″ × 5″ up into the joist + 1 A35'],
        d: `<p>At each of the <b>${N.joists} joists</b>:</p><ol><li>Drive 2 <b>GRK RSS ¼″ × 5″</b> up through both layers into the joist.</li><li>Add a <b>Simpson A35</b> from the plate face to the joist side (6 SD #9 × 1½″ per leg).</li></ol>`,
        add: ['grk', 'a35'], need: [[N.joists * 2, 'GRK RSS ¼″ × 5″'], [N.joists, 'Simpson A35 clips'], [N.joists * 12, 'SD #9 × 1½″']],
      },
    ],
  },
  {
    title: 'Upper wall', time: '1 day',
    tools: ['Rotary hammer + 3/16″ bit', 'Shop vac', 'Impact driver', 'Miter saw'],
    steps: [
      {
        t: 'Upper backers', cam: V.upper,
        d: `<p>Same as the lower backers, between <b>80⅛″</b> and <b>98″</b>: cut ${N.bkU * 2} treated pieces at <b>${inch(UB[1] - UB[0])}</b>, Tapcon layer 1 every 8″, screw layer 2 on.</p>`,
        warn: `<b>No backers in the drain bay</b> (left ${inch(bayX)}). The sink drain's couplings are within 3″ of the block there.`,
        add: ['bkU1', 'bkU1Tapcons', 'bkU2', 'bkU2Screws'],
        need: [[N.bkU * 2, `Treated 2x4 pieces at ${inch(UB[1] - UB[0])}`], [N.bkUTap, '¼″ × 3¼″ hex Tapcons'], [N.bkUScr, '#9 × 3″ screws']],
        c: [['Drain bay: no backers', [bayX / 2, 7.5, 0.1], 'bad']],
      },
      {
        t: 'Upper studs', cam: V.upper,
        d: `<p>Cut <b>${N.upStuds}</b> studs at <b>${inch(upperStudLen)}</b> (the lower-stud offcuts). Set the <b>${N.upFirst}</b> that have a backer, screw each to its backer in 2 rows from its open face, and toe-screw up into the top plate.</p>`,
        warn: 'Same as the lower wall: finish each backed stud\'s screws before its partner goes in.',
        add: ['upStuds', 'upStudScrews'], need: [[N.upFirst, `2x6 studs at ${inch(upperStudLen)}`], [N.upStudScr, '#9 × 3″ screws']],
      },
      {
        t: 'Upper partner studs', cam: V.upper,
        d: `<p>Set the other <b>${N.upLate}</b>: the second stud at each seam pair, the second stud of the double past the drain bay, and the right end stud.</p><p>Screw each partner into its twin from its open face (#9 × 3″, 2 rows at 8″), and toe-screw it up into the top plate.</p>`,
        add: ['upPartners', 'upPartnerScrews'], need: [[N.upLate, `2x6 studs at ${inch(upperStudLen)}`], [N.upPartnerScr, '#9 × 3″ screws']],
      },
      {
        t: 'Upper bottom plate', cam: V.upper, detail: [...D.upperBot, 'Fits up under the studs at 78⅝″'],
        d: `<p>Fit the 2x6 bottom plate up under the studs with its <b>bottom at 78⅝″</b>, from <b>${inch(bayX)}</b> to the right end. Splices at 48″ and 144″.</p><p>Screw up into every stud and into the bottom of each backer.</p>`,
        add: ['upBot', 'upBotScrews'],
        need: [['2', '2x6 × 10′ → 8′-0″, 8′-3½″'], ['1', `93″ precut → ${ftin(f(48) - bayX)}`], [parts.get('upBotScrews').slots.length, '#9 × 3″ screws']],
        c: [['Bottom at 78⅝″', [6, b1 - 0.12, 0.05], 'new'], ['Starts at ' + inch(bayX), [bayX + 0.2, b1 + 0.35, 0.05]]],
      },
    ],
  },
  {
    title: 'Side walls', time: '1 day',
    tools: ['Impact driver', 'Rotary hammer + 3/16″ bit', 'Miter saw', '4′ level', 'Laser or plumb bob'],
    steps: [
      {
        t: 'Ladder blocking in the ceiling', cam: V.ceilingL, detail: [...D.ladder, 'Flat 2x4 between the joists, flush with their bottoms'],
        d: `<p>The side walls run parallel to the joists, so they need something to screw to. Install flat 2x4 blocks <b>between the two joists</b> over each wall line, every 24″, flush with the joist bottoms: <b>2 on the left, 4 on the right</b>.</p><p>Screw through the joists into each block's ends.</p>`,
        add: ['ladder'], need: [[N.ladder, '2x4 blocks ≈14½″ (measure)']],
      },
      {
        t: 'Side top plates', cam: V.ceilingL,
        d: '<p>Screw the double 2x4 top plate up into each block with 2 <b>GRK ¼″ × 5″</b>. The left wall is 4′, the right is 8′.</p>',
        add: ['sideTop', 'ladderGrk'], need: [['2+3', '2x4 × 96″ (right) + 48″ pieces (left)'], [parts.get('ladderGrk').slots.length, 'GRK RSS ¼″ × 5″']],
      },
      {
        t: 'Side bottom plates', cam: V.leftWall, detail: [...D.sideBase, 'Treated plate on sealer, Tapcons at 24″, 2nd plate on top'],
        d: '<p>Sill sealer, then the <b>treated 2x4</b> plate, plumb under the top plate. Tapcon it with <b>¼″ × 3¾″</b> at 24″, then screw the 2nd 2x4 on top.</p>',
        add: ['sideSealer', 'sideBot1', 'sideTapcons', 'sideBot2'],
        need: [['2', 'Treated 2x4 × 8′ (8′ + 4′)'], [N.sideTap, '¼″ × 3¾″ hex Tapcons']],
      },
      {
        t: 'Left wall studs', cam: V.leftWall,
        d: `<p>Cut <b>${N.sideStudsL}</b> studs to about <b>${inch(sideStudLen)}</b> from 104⅝″ precuts and set them 16″ o.c. from the back wall. <b>Measure each spot</b>: slab to joists varies.</p><p>Screw through the plates into each stud end (2 per end, or toe-screw).</p>`,
        add: ['sideStudsL'], need: [[N.sideStudsL, `2x4 studs ≈${inch(sideStudLen)} (from 104⅝″ precuts)`]],
        c: [['4′ wall', [-D4 / 2, 5.6, 2.2], 'muted']],
      },
      {
        t: 'Right wall studs', cam: V.rightWall,
        d: `<p>Same for the 8′ wall: <b>${N.sideStudsR}</b> studs, with a <b>doubled pair at 48″</b> where the two sheets meet.</p>`,
        add: ['sideStudsR'], need: [[N.sideStudsR, `2x4 studs ≈${inch(sideStudLen)} (from 104⅝″ precuts)`]],
        c: [['8′ wall', [L + D4 / 2, 5.6, 6], 'muted'], ['Doubled at 48″', [L + D4 / 2, 3.2, 4], 'new']],
      },
      {
        t: 'Tie the corners', cam: V.leftWall, detail: [...D.tie, '4 × #9 × 3″ into the back wall\'s end stud'],
        d: '<p>Screw each side wall\'s end stud into the back wall\'s end stud with <b>4 × #9 × 3″</b>, spread over the height. That ties the side walls into the block-anchored back wall.</p>',
        add: ['sideTies'], need: [['8', '#9 × 3″ screws']],
      },
    ],
  },
  {
    title: 'Close-in checks', time: '½ day',
    tools: ['Fireblock foam gun', 'Phone camera', 'Tape measure'],
    steps: [
      {
        t: 'Fireblock the gap', cam: V.lowerWide,
        d: '<p>Fill the ¾″ gap behind the studs with <b>fireblock foam</b> at the top plate and at two studs (about 7′ and 14′ in), so the cavity isn\'t one open 20′ run.</p>',
        add: ['foam'], need: [['1', 'GREAT STUFF Fireblock 12 oz']],
        c: [['Fireblock', [f(84), 3.2, 0.1], 'new'], ['Fireblock', [f(168), 3.2, 0.1], 'new']],
        tip: 'Ask your inspector what fireblocking they want behind a furred wall.',
      },
      {
        t: 'Photograph every bay', cam: V.overview,
        d: '<p>Before any plywood goes on, <b>photograph every bay</b> with a tape measure in the shot, especially the pipe band and the drain bay. Those photos show where the pipe is if anyone ever drills.</p><p>Get your framing inspection here, if you have one.</p>',
        c: [['No-screw band', [10, (b0 + b1) / 2, 0.1], 'bad']],
      },
    ],
  },
  {
    title: 'Plywood', time: '1–2 days',
    tools: ['Table or track saw, 60–80T blade', 'Impact driver + T25', 'Countersink (#10)', '220 sanding sponge', 'Painter\'s tape'],
    steps: [
      {
        t: 'Prep the sheets', cam: V.overview,
        d: `<ol><li>Pick sheets for face quality.</li><li>Rip the left sheet and the first right sheet to <b>47¼″</b>. Measure for back sheet 5 and rip it (about 47½″).</li><li>Ease every edge with the 220 sponge, then seal the edges with wipe-on poly.</li><li>Mark the no-screw band on the back of each back-wall sheet: <b>64⅝″ to 76⅛″</b> up from the bottom edge.</li></ol>`,
        tip: 'Planning climbing holds? Install the T-nuts from the back now, 1½″+ off studs and out of the band and drain bay.',
      },
      {
        t: '2½″ spacers', cam: V.sheetsL, detail: [...D.sheetBottom, 'Sheets sit on 2½″ spacers'],
        d: '<p>Set <b>2½″</b> spacer blocks along the base of each wall. The sheets stand on them, which leaves room for the 2″ mats to slide under later.</p>',
        add: ['spacers'],
      },
      {
        t: 'Back sheet 1', cam: V.sheetsL, detail: [...D.bay, 'No screws in the band or drain bay'],
        d: '<p>Hang the left-most back sheet first. Countersink and drive <b>#9 × 2″</b> flat heads: <b>6″</b> on edges, <b>8″</b> in the field and along plates, ⅜″ from edges.</p><p>This sheet comes off for <b>cleanout access</b>, so keep it screws-only.</p>',
        warn: 'Never screw into the band (67⅛″–78⅝″) or the drain bay.',
        add: ['ply1', 'ply1Screws'], need: [['1', '¾″ UV birch 4×8'], [backSheets[0].n, '#9 × 2″ flat-head screws']],
        c: [['Sheet 1 · removable for the cleanout', [2, 5.3, plyT + 0.05], 'new']],
      },
      ...backSheets.slice(1).map((s, i) => ({
        t: `Back sheet ${i + 2}`, cam: i < 2 ? V.sheetsL : V.sheetsR, detail: i === 0 ? [...D.sheetEdge, '⅛″ seam, centered on the doubled studs'] : null,
        d: i === backSheets.length - 2
          ? '<p>Measure the last opening and rip sheet 5 to fit (about 47½″, since the ⅛″ seam gaps add up). Hang and screw it the same way.</p>'
          : `<p>Hang sheet ${i + 2} with a <b>⅛″ gap</b> at the seam, centered on the doubled studs. Same screw pattern.</p>`,
        add: [s.k, `${s.k}Screws`], need: [['1', '¾″ UV birch 4×8' + (i === backSheets.length - 2 ? ' (rip ≈47½″)' : '')], [s.n, '#9 × 2″ flat-head screws']],
      })),
      ...['left', 'right'].map((key) => {
        const ss = sideSheets.filter((x) => x.key === key);
        return {
          t: key === 'left' ? 'Left wall sheet' : 'Right wall sheets', cam: key === 'left' ? V.leftWall : V.rightWall,
          d: key === 'left'
            ? '<p>One sheet ripped to <b>47¼″</b>, butted tight to the back-wall sheet in the corner. Same screw pattern.</p>'
            : '<p><b>47¼″</b> (butted to the back wall) + a full <b>48″</b>, with the seam on the doubled studs at 48″. Same screw pattern.</p>',
          add: ss.flatMap((x) => [x.k, `${x.k}Screws`]),
          need: [[ss.length, '¾″ UV birch 4×8' + (key === 'left' ? ' (rip 47¼″)' : ' (1 ripped 47¼″)')], [ss.reduce((n, x) => n + x.n, 0), '#9 × 2″ flat-head screws']],
        };
      }),
      {
        t: 'Pull the spacers', cam: V.overview,
        d: '<p>Pull the spacer blocks out from under the sheets.</p>',
        remove: ['spacers'],
      },
      {
        t: 'Final check', cam: V.overview,
        d: `<p>Walk every sheet and confirm that <b>no screw is in the band</b> or the drain bay. Don't fill the screw holes: every sheet stays removable.</p><p>That's the walls: ${N.lowStuds + N.upStuds + N.sideStuds} studs, ${N.bkL + N.bkU} backers and ${backSheets.length + sideSheets.length} sheets.</p>`,
        add: ['bandFace'],
        c: [['No-screw band', [10, (b0 + b1) / 2, plyT + 0.05], 'bad'], ['Drain bay', [bayX / 2, 7.4, plyT + 0.05], 'bad']],
        tip: 'Keep the build plans\' A-2 and A-5 sheets with the house: they show where the pipe is.',
      },
    ],
  },
];

// Flatten into a list of substeps with their chapter.
const FLAT = [];
CHAPTERS.forEach((ch, ci) => ch.steps.forEach((s, si) => FLAT.push({ ...s, ci, si })));

// ---- state per substep (which parts are visible before / added / removed) ----
for (let i = 0, vis = new Set(); i < FLAT.length; i++) {
  FLAT[i].before = new Set(vis);
  (FLAT[i].remove || []).forEach((k) => vis.delete(k));
  (FLAT[i].add || []).forEach((k) => vis.add(k));
}
for (const s of FLAT) for (const k of [...(s.add || []), ...(s.remove || [])]) if (!parts.has(k)) console.warn('missing part', k);

// ---- animation ---------------------------------------------------------------------------------
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
const hlCache = new Map();
function hlMat(m) {
  if (!m.isMeshStandardMaterial) return m;
  if (!hlCache.has(m)) {
    const c = m.clone();
    c.emissive = new THREE.Color('#ff8a00');
    c.emissiveIntensity = 0.35;
    hlCache.set(m, c);
  }
  return hlCache.get(m);
}
function setHighlight(p, on) {
  p.obj.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.base) o.userData.base = o.material;
    o.material = on && p.hl ? hlMat(o.userData.base) : o.userData.base;
  });
}
/** e = 0 (start pose) .. 1 (installed). */
function pose(p, sl, e) {
  const k = 1 - e;
  tmpV.copy(sl.pos);
  tmpQ.copy(sl.quat);
  tmpS.copy(sl.scale);
  let shankOut = 0;
  if (p.from === 'drive') {
    const d = easeOut(e);
    const out = (1 - d) * f(2.6);
    tmpV.addScaledVector(sl.axis, out);
    tmpQ.multiply(new THREE.Quaternion().setFromAxisAngle(Y, (1 - d) * 14));
    shankOut = e < 1 ? 1 : 0;
  } else {
    if (p.from) tmpV.add(new THREE.Vector3(...p.from).multiplyScalar(k));
    if (p.scaleFrom) tmpS.set(...p.scaleFrom.map((v, i) => v + (1 - v) * e)).multiply(sl.scale);
  }
  if (sl.inst) {
    sl.inst.setMatrixAt(sl.i, tmpM.compose(tmpV, tmpQ, tmpS));
    const sh = sl.inst.userData.shank;
    sh.setMatrixAt(sl.i, tmpM.compose(tmpV, tmpQ, tmpS.set(shankOut, shankOut, shankOut)));
  } else {
    sl.obj.position.copy(tmpV);
    sl.obj.quaternion.copy(tmpQ);
    sl.obj.scale.copy(tmpS);
  }
}
function flush(p) {
  p.obj.traverse((o) => {
    if (o.isInstancedMesh) o.instanceMatrix.needsUpdate = true;
  });
}
function settle(p) {
  for (const sl of p.slots) pose(p, sl, 1);
  flush(p);
}

let anim = null;
function startAnim(adds, removes) {
  const tracks = [];
  let t = 0.35; // let the camera start moving first
  for (const k of removes) {
    const p = parts.get(k);
    tracks.push({ p, start: 0, stagger: 0, dur: 0.5, dir: -1 });
  }
  if (removes.length) t += 0.4;
  for (const k of adds) {
    const p = parts.get(k);
    const stagger = p.slots.length > 1 ? Math.min(p.stagger, p.spread / p.slots.length) : 0;
    tracks.push({ p, start: t, stagger, dur: p.dur, dir: 1 });
    t += p.dur + stagger * (p.slots.length - 1) + 0.15;
  }
  anim = { t0: performance.now(), tracks, end: t + 0.1 };
}
function runAnim(now) {
  if (!anim) return;
  const t = (now - anim.t0) / 1000;
  for (const tr of anim.tracks) {
    tr.p.slots.forEach((sl, i) => {
      const u = THREE.MathUtils.clamp((t - tr.start - i * tr.stagger) / tr.dur, 0, 1);
      pose(tr.p, sl, tr.dir > 0 ? (tr.p.from === 'drive' ? u : easeOut(u)) : 1 - easeOut(u));
    });
    flush(tr.p);
    if (tr.dir < 0 && t > tr.start + tr.dur) tr.p.obj.visible = false;
  }
  if (t > anim.end) {
    anim = null;
    onAnimDone();
  }
}

// ---- camera tween ----
let camTween = null;
const baseFov = () => (camera.aspect < 0.9 ? 62 : 50);
function flyTo([pos, target, fov], dur = 1.2) {
  const f1 = fov ? Math.max(fov, baseFov()) : baseFov();
  camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...target), f0: camera.fov, f1, start: performance.now(), dur };
}
controls.addEventListener('start', () => (camTween = null));
function runCam(now) {
  if (!camTween) return;
  const u = Math.min(1, (now - camTween.start) / 1000 / camTween.dur), e = easeInOut(u);
  camera.position.lerpVectors(camTween.p0, camTween.p1, e);
  controls.target.lerpVectors(camTween.t0, camTween.t1, e);
  camera.fov = camTween.f0 + (camTween.f1 - camTween.f0) * e;
  camera.updateProjectionMatrix();
  if (u >= 1) camTween = null;
}

// ---- callouts ----
const calloutGroup = new THREE.Group();
scene.add(calloutGroup);
const dimMat = new THREE.LineBasicMaterial({ color: '#1b2130' });
function setCallouts(s) {
  for (const o of [...calloutGroup.children]) {
    calloutGroup.remove(o);
    if (o.element) o.element.remove();
    if (o.geometry) o.geometry.dispose();
  }
  const label = (html, pos, cls = '') => {
    const el = document.createElement('div');
    el.className = `g-callout ${cls}`;
    el.innerHTML = html;
    const o = new CSS2DObject(el);
    o.position.set(...pos);
    calloutGroup.add(o);
  };
  for (const [text, pos, cls] of s.c || []) label(text, pos, cls);
  for (const [a, b, text] of s.dims || []) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A).normalize();
    const n = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(0.12, 0, 0) : new THREE.Vector3(0, 0.12, 0);
    const pts = [A, B, A.clone().add(n), A.clone().sub(n), B.clone().add(n), B.clone().sub(n)];
    calloutGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), dimMat));
    label(text, A.clone().lerp(B, 0.5).toArray(), 'dim');
  }
}

// ---- UI ------------------------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const store = (() => {
  const KEY = 'kid-gym:guide:v1';
  let s = { done: [], seen: [] };
  try {
    s = { ...s, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {}
  return {
    get: () => s,
    save() {
      try {
        localStorage.setItem(KEY, JSON.stringify(s));
      } catch {}
    },
  };
})();
let cur = 0;
let auto = false, autoTimer = null;

function renderPanel(s) {
  const ch = CHAPTERS[s.ci];
  const st = store.get();
  const done = st.done.includes(s.ci);
  const need = s.need?.length
    ? `<div class="g-box g-need"><h3>You need for this step</h3><ul>${s.need.map(([q, w]) => `<li><span class="qty">${q}</span><span>${w}</span></li>`).join('')}</ul></div>`
    : '';
  const box = (cls, h, html) => (html ? `<div class="g-box ${cls}"><h3>${h}</h3>${html}</div>` : '');
  $('g-step').innerHTML = `
    <div class="g-chapter"><div class="g-chapter-no">${s.ci + 1}</div><div><h1>${ch.title}</h1><div class="meta">Step ${s.ci + 1} of ${CHAPTERS.length} · about ${ch.time}</div></div></div>
    <div class="g-dots">${ch.steps.map((_, i) => `<button data-i="${FLAT.findIndex((x) => x.ci === s.ci && x.si === i)}" class="${i === s.si ? 'cur' : ''}">${i + 1}</button>`).join('')}</div>
    <div class="g-sub"><div class="g-sub-no">${s.ci + 1}.${s.si + 1}</div><h2>${s.t}</h2></div>
    <div class="g-body">${s.d}</div>
    ${need}
    ${box('g-warn', 'Careful', s.warn)}
    ${box('g-check', 'Check', s.check)}
    ${box('g-tip', 'Tip', s.tip)}
    ${s.si === 0 ? box('g-tools', 'Tools for this step', `<div class="g-chips">${ch.tools.map((t) => `<span>${t}</span>`).join('')}</div>`) : ''}
    ${s.si === ch.steps.length - 1 ? `<label class="g-done ${done ? 'is-done' : ''}"><input type="checkbox" id="g-done-cb" ${done ? 'checked' : ''}/> Step ${s.ci + 1} (${ch.title}) is done</label>` : ''}
    <div class="g-legend"><span><i style="background:#f6b35a"></i>New in this step</span><span><i style="background:#a7b583"></i>Treated lumber</span><span><i style="background:#2f6fd6"></i>Tapcon</span><span><i style="background:#c9a34e"></i>Screw</span></div>`;
  $('g-step').querySelectorAll('.g-dots button').forEach((b) => b.addEventListener('click', () => go(+b.dataset.i)));
  $('g-done-cb')?.addEventListener('change', (e) => {
    const set = new Set(st.done);
    e.target.checked ? set.add(s.ci) : set.delete(s.ci);
    st.done = [...set];
    store.save();
    renderPanel(s);
    renderToc();
  });
  $('g-panel').scrollTop = 0;
  $('g-crumb').textContent = `${s.ci + 1}.${s.si + 1} · ${s.t}`;
  $('g-progress-bar').style.width = `${((cur + 1) / FLAT.length) * 100}%`;
  $('g-prev').disabled = cur === 0;
    $('g-next').textContent = cur === FLAT.length - 1 ? 'Done ✓' : 'Next ›';
}

function renderToc() {
  const st = store.get();
  $('g-toc-list').innerHTML = CHAPTERS.map((ch, ci) => `
    <li><div class="g-toc-ch ${st.done.includes(ci) ? 'done' : ''}"><div class="n">${st.done.includes(ci) ? '✓' : ci + 1}</div><div><b>${ch.title}</b><span>about ${ch.time} · ${ch.steps.length} parts</span></div></div>
    <ol class="g-toc-subs">${ch.steps.map((s, si) => {
      const i = FLAT.findIndex((x) => x.ci === ci && x.si === si);
      return `<li><button data-i="${i}" class="${i === cur ? 'cur' : ''}"><em>${ci + 1}.${si + 1}</em>${s.t}</button></li>`;
    }).join('')}</ol></li>`).join('');
  $('g-toc-list').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    toggleToc(false);
    go(+b.dataset.i);
  }));
}
function toggleToc(open) {
  $('g-toc').hidden = !open;
  $('g-toc-btn').setAttribute('aria-expanded', String(open));
  if (open) renderToc();
}

let detailView = null;
function go(i, { animate = true } = {}) {
  cur = THREE.MathUtils.clamp(i, 0, FLAT.length - 1);
  const s = FLAT[cur];
  if (anim) anim = null;
  clearTimeout(autoTimer);
  // Reset every part to its state before this substep.
  for (const [k, p] of parts) {
    const shown = s.before.has(k);
    p.obj.visible = shown;
    setHighlight(p, false);
    if (shown) settle(p);
  }
  const removes = (s.remove || []).filter((k) => s.before.has(k));
  const adds = s.add || [];
  if (s.instant) removes.forEach((k) => (parts.get(k).obj.visible = false));
  for (const k of adds) {
    const p = parts.get(k);
    p.obj.visible = true;
    setHighlight(p, true);
    if (animate) {
      for (const sl of p.slots) pose(p, sl, 0);
      flush(p);
    } else settle(p);
  }
  if (animate) startAnim(adds, s.instant ? [] : removes);
  else {
    removes.forEach((k) => (parts.get(k).obj.visible = false));
    onAnimDone();
  }
  setCallouts(s);
  flyTo(s.cam, animate ? 1.2 : 0.01);
  detailView = s.detail || null;
  if (detailView) {
    detailCam.position.set(...detailView[0]);
    detailCam.lookAt(...detailView[1]);
    $('g-inset-cap').textContent = detailView[2] || '';
  }
  $('g-inset').hidden = !detailView;
  layoutInset();
  renderPanel(s);
  try {
    history.replaceState(null, '', `#${s.ci + 1}.${s.si + 1}`);
  } catch {}
  const st = store.get();
  if (!st.seen.includes(cur)) {
    st.seen.push(cur);
    store.save();
  }
}
function onAnimDone() {
  if (auto && cur < FLAT.length - 1) autoTimer = setTimeout(() => go(cur + 1), 2600);
  else if (auto) setAuto(false);
}
function setAuto(on) {
  auto = on;
  $('g-auto').classList.toggle('on', on);
  $('g-auto').innerHTML = on ? '<span class="ic">❚❚</span><span class="lb"> Pause</span>' : '<span class="ic">▶</span><span class="lb"> Auto</span>';
  clearTimeout(autoTimer);
  if (on && !anim) onAnimDone();
}

$('g-prev').addEventListener('click', () => go(cur - 1));
$('g-next').addEventListener('click', () => (cur < FLAT.length - 1 ? go(cur + 1) : toggleToc(true)));
$('g-replay').addEventListener('click', () => go(cur));
$('g-auto').addEventListener('click', () => setAuto(!auto));
$('g-toc-btn').addEventListener('click', () => toggleToc($('g-toc').hidden));
$('g-toc-close').addEventListener('click', () => toggleToc(false));
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return;
  if (e.key === 'ArrowRight') go(cur + 1);
  else if (e.key === 'ArrowLeft') go(cur - 1);
  else if (e.key === ' ') {
    e.preventDefault();
    go(cur);
  } else if (e.key === 'Escape') toggleToc(false);
});

// ---- sizing + render loop ------------------------------------------------------------------------
let inset = null;
function layoutInset() {
  const w = stage.clientWidth, h = stage.clientHeight;
  const iw = Math.round(w < 600 ? Math.min(w * 0.5, (h - 140) * 1.25) : Math.min(w * 0.36, 340, (h - 150) * 1.25));
  const ih = Math.round(iw * 0.75);
  inset = detailView && iw > 120 ? { x: w - iw - (w < 600 ? 8 : 14), y: w < 600 ? 56 : 64, w: iw, h: ih } : null;
  const el = $('g-inset');
  if (inset) Object.assign(el.style, { left: `${inset.x}px`, top: `${inset.y}px`, width: `${inset.w}px`, height: `${inset.h}px` });
  el.hidden = !inset;
  detailCam.aspect = iw / ih;
  detailCam.updateProjectionMatrix();
}
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  const want = FLAT[cur]?.cam?.[2];
  camera.fov = want ? Math.max(want, baseFov()) : baseFov();
  camera.updateProjectionMatrix();
  layoutInset();
}
new ResizeObserver(resize).observe(stage);

renderer.setAnimationLoop((now) => {
  runAnim(now);
  runCam(now);
  controls.update();
  room.update(camera);
  const pulse = 0.28 + 0.14 * Math.sin(now / 260);
  for (const m of hlCache.values()) m.emissiveIntensity = pulse;
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, w, h);
  renderer.render(scene, camera);
  if (inset) {
    calloutGroup.visible = false;
    const y = h - inset.y - inset.h;
    renderer.setScissorTest(true);
    renderer.setScissor(inset.x, y, inset.w, inset.h);
    renderer.setViewport(inset.x, y, inset.w, inset.h);
    renderer.render(scene, detailCam);
    renderer.setScissorTest(false);
    calloutGroup.visible = true;
  }
  labelRenderer.render(scene, camera);
});

// Start at the hash (#3.2) or the first step.
{
  const m = location.hash.match(/^#(\d+)\.(\d+)/);
  const i = m ? FLAT.findIndex((s) => s.ci === +m[1] - 1 && s.si === +m[2] - 1) : 0;
  resize();
  camera.position.set(10, 6.2, 17.5);
  controls.target.set(10, 3.6, 0);
  go(Math.max(0, i), { animate: true });
}
Object.assign(window, { THREE, scene, camera, controls, parts, go, FLAT });
