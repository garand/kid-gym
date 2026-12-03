// Walls + 4x8 plywood.
//
// BACK WALL = two short 2x6 walls, one below the sewer line and one above it, both anchored
// to the block with steel angles. The plywood alone bridges the pipe band in between, so the
// finished wall sits just in front of the pipe (pipe depth + clearance + plywood) instead of
// pipe + a full stud wall. Nothing (no framing, no screws) lives in the pipe band.
//
// SIDE WALLS = ordinary freestanding 2x4 walls, perpendicular to the block.
//
// Seams: sheets start from the back corners on a 4' module. Studs are laid out 16" o.c. from
// those same corners, and every seam lands on a DOUBLED stud (two studs meeting at the seam),
// so each sheet edge has a full 1½" of wood behind it. Corner/end edges get nailers.
//
// Plywood starts just above the mats, so the mats slide under its bottom edge and butt against
// the framing. That way the plywood's thickness doesn't eat into the mat run.
// Sheets are screwed only (no glue) so any one can come off for access.
import * as THREE from 'three';
import { IN, fmtFtIn } from './units.js';
import { woodTexture } from './textures.js';

const T = 1.5 * IN; // lumber thickness
const D4 = 3.5 * IN; // 2x4 depth (side walls)
const D6 = 5.5 * IN; // 2x6 depth (back walls)
const SHEET_W = 4, SHEET_H = 8;
const SEAM_GAP = 1 / 16 * IN; // each side, so 1/8" between sheets

/** Stud centers along a wall of length `len`: forced ones first, then the regular layout. */
function layoutStuds(len, spacing, origin, forced) {
  const out = [];
  const add = (x) => {
    if (x < T / 2 - 1e-6 || x > len - T / 2 + 1e-6) return;
    if (out.some((c) => Math.abs(c - x) < T - 1e-6)) return; // would overlap an existing stud
    out.push(x);
  };
  forced.forEach(add);
  let x = origin - Math.floor((origin - T / 2) / spacing) * spacing;
  for (; x <= len - T / 2 + 1e-6; x += spacing) add(x);
  return out.sort((a, b) => a - b);
}

/**
 * Stud wall in local space: runs along +x for `len`, depth along +z, from yBot to yTop.
 * Returns { group, studLen }.
 */
function studWall(len, yBot, yTop, centers, { bottom = 1, top = 2, depth = D4, blockingY = null }, material) {
  const g = new THREE.Group();
  const plate = (y) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(len, T, depth), material);
    p.position.set(len / 2, y, depth / 2);
    g.add(p);
  };
  for (let i = 0; i < bottom; i++) plate(yBot + T * (i + 0.5));
  for (let i = 0; i < top; i++) plate(yTop - T * (i + 0.5));
  const s0 = yBot + bottom * T, s1 = yTop - top * T;
  const studLen = s1 - s0;
  const geo = new THREE.BoxGeometry(T, studLen, depth);
  for (const x of centers) {
    const s = new THREE.Mesh(geo, material);
    s.position.set(x, s0 + studLen / 2, depth / 2);
    g.add(s);
  }
  if (blockingY != null) {
    for (let i = 0; i < centers.length - 1; i++) {
      const a = centers[i] + T / 2, b = centers[i + 1] - T / 2;
      if (b - a < 0.02) continue;
      const blk = new THREE.Mesh(new THREE.BoxGeometry(b - a, T, depth), material);
      blk.position.set((a + b) / 2, blockingY, depth / 2);
      g.add(blk);
    }
  }
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  return { group: g, studLen };
}

/**
 * Builds framing (always) and plywood (when cfg.plywood).
 * Returns { framing, sheets, info, sheetAt(raycaster), applyRemoved(ids), update(camera) }.
 */
export function buildWalls(cfg, ctx, lumber) {
  const { L, H, band, blockZ } = ctx;
  const sp = cfg.studSpacingIn * IN;
  const plyT = (cfg.plywoodIn || 0.75) * IN;
  const aboveMats = cfg.plywoodAboveMats !== false;
  const y0 = aboveMats ? ctx.matTop + 0.5 * IN : 0.5 * IN; // bottom edge of the sheets: ½" over the mats
  // Wall height: a 97⅛" wall (same as a precut-stud wall) that stays under the pipes/wires/ducts
  // hung on the joists, tied up to the joists with 2x4 spacer blocks.
  const wallH = cfg.wallToJoists ? H : Math.min(H, (1.5 + 92.625 + 3) * IN);
  const top = (cfg.topFiller ? H : wallH) - 0.125 * IN;
  const y1 = Math.min(y0 + SHEET_H, top);
  const needsFiller = !!cfg.topFiller && top - y1 > 0.125 * IN;

  const seamsIn = (len, start = 0) => {
    const s = [];
    for (let x = SHEET_W; x < len - 1e-6; x += SHEET_W) if (x > start) s.push(x);
    return s;
  };
  // Doubled stud at every seam: two studs face to face, meeting right at the seam.
  const pairs = (seams) => seams.flatMap((s) => [s - T / 2, s + T / 2]);

  const framing = new THREE.Group();
  framing.name = 'walls';
  const steel = new THREE.MeshStandardMaterial({ color: '#9aa1a9', metalness: 0.8, roughness: 0.35 });
  const walls = [];

  // ---- back wall: lower + upper 2x6 walls around the pipe band ---------------
  {
    const len = L + 2 * D4; // runs behind the side walls
    const toLocal = (x) => x + D4;
    const forced = [T / 2, len - T / 2, toLocal(T / 2), toLocal(L - T / 2), ...pairs(seamsIn(L)).map(toLocal)];
    const centers = layoutStuds(len, sp, toLocal(0), forced);
    const lower = studWall(len, 0, band.y0, centers, { bottom: 2, top: 1, depth: D6 }, lumber);
    lower.group.position.set(-D4, 0, -D6);
    framing.add(lower.group);
    // Upper wall starts to the right of the sink-drain bay (the drain comes within ~¼" of the
    // plywood, so nothing can be framed in front of it). Only the double top plate, tied to the
    // block, continues across the bay. The first stud past the bay is doubled.
    const bayX = ctx.drainBay || 0; // world x where upper framing may start
    const u0 = bayX > 0 ? toLocal(bayX) : 0;
    const upperCenters = [...new Set([...(bayX > 0 ? [u0 + T / 2, u0 + 1.5 * T] : []), ...centers.filter((c) => c >= u0 + 2 * T)])]
      .sort((a, b) => a - b)
      .map((c) => c - u0);
    const upper = studWall(len - u0, band.y1, wallH, upperCenters, { bottom: 1, top: 2, depth: D6, blockingY: needsFiller ? y1 : null }, lumber);
    upper.group.position.set(-D4 + u0, 0, -D6);
    framing.add(upper.group);
    if (u0 > 0) {
      for (const y of [wallH - T / 2, wallH - 1.5 * T]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(u0, T, D6), lumber);
        p.position.set(-D4 + u0 / 2, y, -D6 / 2);
        p.castShadow = p.receiveShadow = true;
        framing.add(p);
      }
    }
    // BACKERS: every back-wall stud (one per doubled pair) is sistered to a "backer": two treated 2x4s laid flat on the
    // block (3" deep x 3½" wide). The first layer is Tapconned to the block (¼" x 3¼" hex, every 8",
    // staggered), the second is screwed to the first, and the 2x6 stud screws through its side into
    // the backer (2¼" of overlap). No adhesive, so it all unscrews later.
    const BK_W = 3.5 * IN, BK_D = 3 * IN;
    const studXs = (list, off) => list.map((c) => c + off - D4); // world x of stud centers
    const backerTapcons = { lower: 0, upper: 0 };
    let backerCount = 0;
    const backerRanges = { lower: [], upper: [] };
    const placeBackers = (xs, y0b, y1b, which, minX = -Infinity) => {
      const occupied = xs.map((x) => [x - T / 2, x + T / 2]);
      const placed = [];
      const free = (lo, hi) =>
        lo >= Math.max(-D4, minX) - 1e-6 && hi <= L + D4 + 1e-6 &&
        !occupied.some(([a, b]) => lo < b - 1e-6 && hi > a + 1e-6) &&
        !placed.some(([a, b]) => lo < b - 1e-6 && hi > a + 1e-6);
      const backed = new Set();
      for (const x of xs) {
        // Doubled (seam) pairs get ONE backer: the stud-to-backer screws are driven through the
        // stud from its open face, and in a pair that face is covered by the partner. So the first
        // stud is set and screwed to its backer, then the partner is screwed to it from its own
        // open face (which must not be blocked by a second backer).
        if (xs.some((o) => o !== x && Math.abs(o - x) < T + 1e-6 && backed.has(o))) continue;
        const right = [x + T / 2, x + T / 2 + BK_W], left = [x - T / 2 - BK_W, x - T / 2];
        const pick = free(...right) ? right : free(...left) ? left : null;
        if (!pick) continue; // tight against another stud: they're screwed together instead
        placed.push(pick);
        backed.add(x);
        const h = y1b - y0b;
        for (const [dz, mat] of [[0, lumber], [1.5 * IN, lumber]]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(BK_W, h, 1.5 * IN), mat);
          m.position.set((pick[0] + pick[1]) / 2, y0b + h / 2, blockZ + dz + 0.75 * IN);
          m.castShadow = m.receiveShadow = true;
          framing.add(m);
        }
        // Tapcon heads (shown on the first layer's face is hidden; we count them instead).
        backerTapcons[which] += Math.max(2, Math.floor(h / (8 * IN)) + 1);
        backerCount++;
      }
      backerRanges[which] = placed.map(([a, b]) => [a, b]);
      return placed.length;
    };
    const lowerBackers = placeBackers(studXs(centers, 0), 2 * T, band.y0 - T, 'lower');
    // Upper backers stay right of the drain bay (the drain's couplings come within ~2¾" of the block).
    const upperBackers = placeBackers(studXs(upperCenters, u0), band.y1 + T, wallH - 2 * T, 'upper', bayX);
    walls.push({
      key: 'back',
      name: 'Back wall',
      studsWorld: [...new Set([...centers, ...upperCenters.map((c) => c + u0)])].sort((a, b) => a - b).map((c) => c - D4),
      lowerStuds: centers.map((c) => c - D4),
      upperStuds: upperCenters.map((c) => c + u0 - D4),
      bayX,
      sheetsFrom: 0,
      sheetsTo: L,
      plates: [[0, 2 * T], [band.y0 - T, band.y0], [band.y1, band.y1 + T, bayX], [wallH - 2 * T, wallH]],
      skip: [band.y0, band.y1],
      lowerStud: lower.studLen,
      upperStud: upper.studLen,
      studCount: centers.length + upperCenters.length,
      lowerBackers,
      upperBackers,
      backerTapcons,
      backerRanges,
      backerLenLower: band.y0 - T - 2 * T,
      backerLenUpper: wallH - 2 * T - (band.y1 + T),
      lowerCount: centers.length,
      upperCount: upperCenters.length,
    });
  }

  // ---- side walls -------------------------------------------------------------
  for (const side of ['left', 'right']) {
    const len = side === 'left' ? cfg.leftWallFt : cfg.rightWallFt;
    if (!(len > 0)) continue;
    const forced = [T / 2, len - T / 2, ...pairs(seamsIn(len))];
    const centers = layoutStuds(len, sp, 0, forced);
    const w = studWall(len, 0, wallH, centers, { bottom: 2, top: 2, depth: D4, blockingY: needsFiller ? y1 : null }, lumber);
    w.group.rotation.y = -Math.PI / 2; // local +x -> world +z, local +z -> world -x
    w.group.position.set(side === 'left' ? 0 : L + D4, 0, 0);
    framing.add(w.group);
    walls.push({
      key: side,
      name: side === 'left' ? 'Left wall' : 'Right wall',
      len,
      studsWorld: centers,
      sideStudLen: w.studLen,
      sheetsFrom: plyT, // the back wall's sheets run into the corner; these butt against them
      sheetsTo: len,
      plates: [[0, 2 * T], [wallH - 2 * T, wallH]],
      skip: null,
      sideStud: w.studLen,
      studCount: centers.length,
    });
  }

  // ---- tie the wall tops to the joists ----------------------------------------
  const jx = ctx.allJoistXs;
  const gapH = H - wallH;
  const addSpacer = (x, z, sx, sz) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(sx, gapH, sz), lumber);
    s.position.set(x, wallH + gapH / 2, z);
    framing.add(s);
  };
  // Full-height walls: the double top plate screws straight up into every joist it crosses (2 GRK
  // ¼" x 5" each) with an A35 clip. If the wall is ever built short of the joists, a 2x6 spacer
  // block fills the gap at each joist instead. The wall is ~6" from where the joists bear on the block, so joist
  // deflection there is ~0 and a solid tie won't load the wall. (Gas line gets moved clear; wiring
  // gets re-stapled to joist sides or the block is notched around it.)
  let backSpacers = 0;
  if (gapH > 0.01) {
    for (const x of jx.filter((x) => x > -D4 + T && x < L + D4 - T)) {
      addSpacer(x, -D6 / 2, ctx.jw, D6);
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.06 * IN, 3 * IN, 1.5 * IN), steel);
      clip.position.set(x + ctx.jw / 2 + 0.03 * IN, wallH + gapH / 2, -D6 / 2);
      framing.add(clip);
      backSpacers++;
    }
  }
  // Side walls run parallel to the joists, so they tie into flat 2x4 ladder blocking.
  let ladder = 0;
  for (const w of walls) {
    if (w.key === 'back') continue;
    const xc = w.key === 'left' ? -D4 / 2 : L + D4 / 2;
    const xa = Math.max(...jx.filter((x) => x <= xc)), xb = Math.min(...jx.filter((x) => x > xc));
    if (!isFinite(xa) || !isFinite(xb)) continue;
    const a = xa + ctx.jw / 2, b = xb - ctx.jw / 2;
    for (let z = T / 2 + 0.25; z <= w.len - T / 2 + 1e-6; z += 2) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(b - a, T, D4), lumber);
      const zz = Math.min(z, w.len - D4 / 2);
      blk.position.set((a + b) / 2, H + T / 2, zz);
      framing.add(blk);
      ladder++;
      if (gapH > 0.01) addSpacer(xc, zz, D4, T);
    }
  }

  // ---- sheets ---------------------------------------------------------------
  const sheets = new THREE.Group();
  sheets.name = 'plywood';
  sheets.visible = !!cfg.plywood;
  const grain = woodTexture().clone();
  grain.center.set(0.5, 0.5);
  grain.rotation = Math.PI / 2; // face grain runs the 8' direction
  grain.needsUpdate = true;
  const solids = ['#f6e2b8', '#f2dcae', '#f9e8c4'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, map: grain, roughness: 0.85 }),
  );
  const ghost = new THREE.MeshBasicMaterial({ color: '#c79a52', transparent: true, opacity: 0.1, depthWrite: false });
  const edgeMat = new THREE.LineDashedMaterial({ color: '#a8742c', dashSize: 0.2, gapSize: 0.12 });
  const screwMat = new THREE.MeshStandardMaterial({ color: '#5d6168', metalness: 0.7, roughness: 0.4 });
  const screwGeoZ = new THREE.CylinderGeometry(0.17 * IN, 0.17 * IN, 0.05 * IN, 8).rotateX(Math.PI / 2);
  const screwGeoX = new THREE.CylinderGeometry(0.17 * IN, 0.17 * IN, 0.05 * IN, 8).rotateZ(Math.PI / 2);
  // "No screws" band marker on the back wall face.
  const bandMark = new THREE.Mesh(
    new THREE.PlaneGeometry(L, band.y1 - band.y0),
    new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.1, depthWrite: false }),
  );
  bandMark.position.set(L / 2, (band.y0 + band.y1) / 2, plyT + 0.01 * IN);
  sheets.add(bandMark);
  let bayMark = null;
  if (ctx.drainBay > 0) {
    const h = wallH - 2 * T - band.y1;
    bayMark = new THREE.Mesh(new THREE.PlaneGeometry(ctx.drainBay, h), bandMark.material);
    bayMark.position.set(ctx.drainBay / 2, band.y1 + h / 2, plyT + 0.01 * IN);
  }

  const pickables = [];
  const byId = new Map();
  let seamCount = 0, seamsOnStud = 0, edgesBacked = 0, edgeCount = 0, screwTotal = 0;
  const onStudPair = (w, e) => [e - T / 2, e + T / 2].every((p) => w.studsWorld.some((c) => Math.abs(c - p) < 0.05 * IN));
  const backedByStud = (w, e) => w.studsWorld.some((c) => e >= c - T / 2 - 1e-6 && e <= c + T / 2 + 1e-6);

  // Screws: 6" o.c. on sheet edges, 12" in the field, 8" along plates. Never in the pipe band.
  function screwPoints(w, a, b, ya, yb) {
    const pts = [];
    const inSkip = (y) => w.skip && y > w.skip[0] - 0.25 * IN && y < w.skip[1] + 0.25 * IN;
    const near = (list, c) => !list || list.some((s) => Math.abs(s - c) < 0.01 * IN);
    for (const c of w.studsWorld) {
      if (c < a - 0.01 * IN || c > b + 0.01 * IN) continue; // stud under this sheet
      const inLower = near(w.lowerStuds, c), inUpper = near(w.upperStuds, c);
      const atEdge = Math.abs(c - a) < 1 * IN || Math.abs(c - b) < 1 * IN;
      const x = Math.min(b - 0.375 * IN, Math.max(a + 0.375 * IN, c));
      const step = (atEdge ? 6 : 8) * IN; // 6" on edges, 8" in the field
      for (let y = ya + 3 * IN; y <= yb - 2 * IN; y += step) {
        if (inSkip(y)) continue;
        if (w.skip && y < w.skip[0] && !inLower) continue;
        if (w.skip && y > w.skip[1] && !inUpper) continue;
        pts.push([x, y]);
      }
    }
    for (const [lo, hi, xMin = -Infinity] of w.plates) {
      if (hi < ya + 0.375 * IN || lo > yb - 0.375 * IN) continue;
      const y = Math.min(hi - 0.375 * IN, yb - 0.375 * IN, Math.max(lo + 0.375 * IN, ya + 0.5 * IN, (lo + hi) / 2));
      for (let x = a + 4 * IN; x <= b - 2 * IN; x += 8 * IN) if (x > xMin + T) pts.push([x, y]);
    }
    return pts;
  }

  function addSheet(w, idx, a, b, ya, yb, isFiller) {
    const id = `${w.key}-${idx}${isFiller ? '-top' : ''}`;
    const width = b - a - 2 * SEAM_GAP, height = yb - ya;
    const mid = (a + b) / 2, ymid = (ya + yb) / 2;
    let geo, pos, screwGeo, toWorld;
    if (w.key === 'back') {
      geo = new THREE.BoxGeometry(width, height, plyT);
      pos = [mid, ymid, plyT / 2];
      screwGeo = screwGeoZ;
      toWorld = (al, y) => [al, y, plyT + 0.02 * IN];
    } else {
      const fx = w.key === 'left' ? plyT / 2 : L - plyT / 2;
      geo = new THREE.BoxGeometry(plyT, height, width);
      pos = [fx, ymid, mid];
      screwGeo = screwGeoX;
      const sx = w.key === 'left' ? plyT + 0.02 * IN : L - plyT - 0.02 * IN;
      toWorld = (al, y) => [sx, y, al];
    }
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(geo, solids[(idx + (isFiller ? 1 : 0)) % solids.length]);
    mesh.position.set(...pos);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.sheetId = id;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
    edges.computeLineDistances();
    edges.position.copy(mesh.position);
    edges.visible = false;
    const pts = screwPoints(w, a, b, ya, yb);
    screwTotal += pts.length;
    const screws = new THREE.InstancedMesh(screwGeo, screwMat, Math.max(1, pts.length));
    screws.count = pts.length;
    const m = new THREE.Matrix4();
    pts.forEach(([al, y], i) => screws.setMatrixAt(i, m.makeTranslation(...toWorld(al, y))));
    g.add(mesh, edges, screws);
    w.sheetGroup.add(g);
    pickables.push(mesh);
    byId.set(id, {
      mesh, edges, screws, solid: mesh.material,
      label: `${w.name} sheet ${idx + 1} of ${w.sheetCount}${isFiller ? ' (top filler)' : ''}`,
      size: `${fmtFtIn(b - a)} × ${fmtFtIn(yb - ya)}`,
      screwCount: pts.length,
    });
  }

  for (const w of walls) {
    w.sheetGroup = new THREE.Group();
    w.sheetGroup.name = `${w.key}-sheets`;
    sheets.add(w.sheetGroup);
    const edges = [w.sheetsFrom, ...seamsIn(w.sheetsTo, w.sheetsFrom), w.sheetsTo];
    w.sheetCount = edges.length - 1;
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i], b = edges[i + 1];
      if (b - a < 0.05) continue;
      addSheet(w, i, a, b, y0, y1, false);
      if (needsFiller) addSheet(w, i, a, b, y1, top, true);
    }
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (i === 0 || i === edges.length - 1) {
        edgeCount++;
        if (backedByStud(w, e)) edgesBacked++;
      } else {
        seamCount++;
        if (onStudPair(w, e)) seamsOnStud++;
      }
    }
  }
  walls[0].sheetGroup.add(bandMark);
  if (bayMark) walls[0].sheetGroup.add(bayMark);

  const back = walls[0];
  const inch = (v) => Math.round(v * 12 * 1000) / 1000;
  const layout = {
    back: {
      lower: walls[0].lowerStuds.map(inch),
      upper: walls[0].upperStuds.map(inch),
      backersLower: walls[0].backerRanges.lower.map((r) => r.map(inch)),
      backersUpper: walls[0].backerRanges.upper.map((r) => r.map(inch)),
      bayX: inch(walls[0].bayX || 0),
    },
    sides: walls.filter((w) => w.key !== 'back').map((w) => ({ key: w.key, len: inch(w.len), studs: w.studsWorld.map(inch), sheetEdges: [w.sheetsFrom, ...seamsIn(w.sheetsTo, w.sheetsFrom), w.sheetsTo].map(inch) })),
    backSheetEdges: [0, ...seamsIn(L), L].map(inch),
    joists: jx.map(inch),
    wallH: inch(wallH), y0: inch(y0), y1: inch(y1), band: [inch(band.y0), inch(band.y1)], plyT: inch(plyT),
  };
  const info = {
    layout,
    sheets: byId.size,
    fullSheets: walls.reduce((n, w) => n + w.sheetCount, 0),
    seams: seamCount,
    seamsOnStud,
    edges: edgeCount,
    edgesBacked,
    filler: needsFiller,
    wallH,
    sheetH: y1 - y0,
    sheetBottom: y0,
    band,
    lowerStud: back.lowerStud,
    lowerBackers: back.lowerBackers,
    upperBackers: back.upperBackers,
    backerTapcons: back.backerTapcons,
    backerLenLower: back.backerLenLower,
    backerLenUpper: back.backerLenUpper,
    backSpacers,
    lowerCount: back.lowerCount,
    upperCount: back.upperCount,
    drainBay: ctx.drainBay || 0,
    upperStud: back.upperStud,
    backStuds: back.studCount,
    sideStud: walls.find((w) => w.sideStud)?.sideStud,
    sideStuds: walls.filter((w) => w.key !== 'back').reduce((n, w) => n + w.studCount, 0),
    ladder,
    screws: screwTotal,
    ok: seamsOnStud === seamCount && edgesBacked === edgeCount,
  };

  function applyRemoved(ids) {
    const off = new Set(ids || []);
    for (const [id, s] of byId) {
      const removed = off.has(id);
      s.mesh.material = removed ? ghost : s.solid;
      s.mesh.castShadow = !removed;
      s.edges.visible = removed;
      s.screws.visible = !removed;
    }
    info.removed = [...off].filter((id) => byId.has(id)).length;
  }
  applyRemoved(cfg.removedSheets);

  function sheetAt(raycaster) {
    if (!sheets.visible) return null;
    const hit = raycaster.intersectObjects(pickables, false).find((h) => h.object.parent.parent.visible);
    if (!hit) return null;
    const id = hit.object.userData.sheetId;
    return { id, ...byId.get(id), distance: hit.distance };
  }

  // Side-wall sheets hide when the camera is outside that wall, so they never block the view in.
  function update(camera) {
    for (const w of walls) {
      if (w.key === 'left') w.sheetGroup.visible = camera.position.x > 0;
      else if (w.key === 'right') w.sheetGroup.visible = camera.position.x < L;
      else w.sheetGroup.visible = camera.position.z > 0;
    }
  }

  return { framing, sheets, info, sheetAt, applyRemoved, update, wallFace: cfg.plywood ? plyT : 0 };
}
