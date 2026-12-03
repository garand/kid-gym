import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { IN, fmtFtIn } from './units.js';
const fmtIn = (inch) => `${Math.round(inch * 4) / 4}"`.replace('.25"', '¼"').replace('.5"', '½"').replace('.75"', '¾"');
import { cmuTextures, woodTexture, repeated } from './textures.js';
import { JOISTS } from './store.js';
import { buildWalls } from './walls.js';

// Layout (feet): x = 0..L between the side walls; z = 0 is the face of the 20' back stud wall,
// the gym runs z = 0..W. Behind the stud wall is the gap (sewer line), then the block wall.

export const MAT_SCHEMES = {
  byrg: { label: 'Blue / yellow / red / green', colors: ['#2463c9', '#f2c230', '#cf3540', '#2e9e55'] },
  'blue-red': { label: 'Blue / red', colors: ['#2463c9', '#cf3540'] },
  blue: { label: 'All blue', colors: ['#2463c9'] },
  rainbow: { label: 'Rainbow', colors: ['#e0463c', '#f29a2e', '#f2cc3b', '#45ad68', '#2f7fd6', '#7c4fc9'] },
  'gray-teal': { label: 'Gray / teal', colors: ['#5d6672', '#1b9c97'] },
};

export const WALL_FINISHES = {
  raw: { label: 'Raw block', color: '#c9c5bc' },
  white: { label: 'Painted white', color: '#f4f2ec' },
  gray: { label: 'Painted gray', color: '#a3a9ae' },
};

const EXT = 6; // how far the block wall / ceiling continue past each end of the gym (ft)

/** Derived measurements every other module uses. */
export function roomContext(cfg) {
  const J = JOISTS[cfg.joist] || JOISTS['2x10'];
  const L = cfg.length, W = cfg.width, H = cfg.ceilingHeight;
  const matTop = cfg.matThicknessIn * IN;
  const studD = 3.5 * IN;
  const sp = Math.max(6, cfg.joistSpacingIn) * IN;
  const allJoistXs = [];
  let x0 = cfg.joistOffsetIn * IN;
  while (x0 - sp >= -EXT) x0 -= sp;
  for (let x = x0; x <= L + EXT + 1e-6; x += sp) allJoistXs.push(x);
  return {
    L, W, H, matTop, studD,
    jd: J.depthIn * IN,
    jw: J.widthIn * IN,
    iJoist: !!J.iJoist,
    joistLabel: J.label,
    spacingIn: cfg.joistSpacingIn,
    blockZ: -((cfg.pipeDepthIn ?? 6) + (cfg.pipeClearIn ?? 0.25)) * IN, // block face (z = 0 is the back of the plywood)
    wallT: 8 * IN,
    blockTop: H - 1.5 * IN, // sill plate sits between the block and the joists
    wallTop: H, // top of the back stud wall (what wall-mounted gear attaches to)
    drop: H - matTop, // mat surface to bottom of joists
    wallFace: cfg.plywood ? (cfg.plywoodIn || 0.75) * IN : 0, // finished face of the back wall
    leftWallFt: cfg.leftWallFt || 0, // side walls run out from the back wall at x = 0 and x = L
    rightWallFt: cfg.rightWallFt || 0,
    allJoistXs,
    joistXs: allJoistXs.filter((x) => x >= 0 && x <= L), // ones over the gym, for snapping
  };
}

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.isCSS2DObject && o.element?.parentNode) o.element.remove();
  });
}

export function buildRoom(cfg) {
  const ctx = roomContext(cfg);
  // Stanchions + how the mats fit between the finished back wall and them.
  {
    const n = Math.max(0, cfg.columnCount | 0);
    const r = (cfg.columnDiaIn || 3) * IN / 2;
    const z = (cfg.columnFromBlockIn || 152.5) * IN + ctx.blockZ;
    ctx.columns = Array.from({ length: n }, (_, i) => ({ x: (ctx.L * (i + 1)) / (n + 1), z, r }));
    const matDepth = Math.ceil(ctx.W / Math.max(1, cfg.matOrient !== 'across' ? cfg.matWidthFt : cfg.matLengthFt) - 1e-6) * (cfg.matOrient !== 'across' ? cfg.matWidthFt : cfg.matLengthFt);
    ctx.matsStart = cfg.plywoodAboveMats === false ? ctx.wallFace : 0; // mats slide under the plywood
    const matsFront = ctx.matsStart + Math.min(matDepth, ctx.W);
    ctx.mats = { front: matsFront, clearance: n ? z - r - matsFront : null, depth: Math.min(matDepth, ctx.W) };
    ctx.stackIn = (cfg.pipeDepthIn ?? 6) + (cfg.pipeClearIn ?? 0.25) + (cfg.plywood && cfg.plywoodAboveMats === false ? cfg.plywoodIn : 0); // block face to where the mats stop
  }
  const { L, W, H, matTop, jd, jw, wallT, blockTop, blockZ, studD } = ctx;
  const group = new THREE.Group();
  group.name = 'room';
  const cutaways = [];
  const fullLen = L + 2 * EXT;

  // ---- Concrete slab -------------------------------------------------------
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(fullLen, W - blockZ + 4), std('#bdbab3', { roughness: 0.95 }));
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(L / 2, -0.002, (W + blockZ + 4) / 2);
  slab.receiveShadow = true;
  group.add(slab);

  // ---- Gymnastics mats: a grid of folding mats (4'x10'), each with 2.5' panels
  // whose colors repeat in order within every mat.
  const mats = new THREE.Group();
  mats.name = 'mats';
  const scheme = (MAT_SCHEMES[cfg.matScheme] || MAT_SCHEMES.byrg).colors;
  const matMats = scheme.map((c) => std(c, { roughness: 0.55 }));
  const foldGap = 0.15 * IN; // crease between panels of one mat
  const matGap = 0.5 * IN; // seam where two mats butt together
  const mLen = Math.max(1, cfg.matLengthFt || 10);
  const mWid = Math.max(1, cfg.matWidthFt || 4);
  const pw = Math.max(0.5, Math.min(mLen, cfg.matPanelFt || 2.5));
  const along = cfg.matOrient !== 'across'; // long side parallel to the back wall
  const sizeX = along ? mLen : mWid, sizeZ = along ? mWid : mLen;
  const panelGeo = (sx, sz) => new RoundedBoxGeometry(sx, matTop, sz, 2, Math.min(0.6 * IN, matTop / 2 - 0.001, sx / 2 - 0.001, sz / 2 - 0.001));
  let matCount = 0;
  for (let mx = 0; mx < L - 1e-6; mx += sizeX) {
    for (let mz = 0; mz < W - 1e-6; mz += sizeZ) {
      matCount++;
      const wx = Math.min(sizeX, L - mx), wz = Math.min(sizeZ, W - mz); // trimmed at the room edge
      const lenRun = along ? wx : wz; // panels step along the mat's long side
      for (let i = 0, s = 0; s < lenRun - 1e-6; i++, s += pw) {
        const p = Math.min(pw, lenRun - s);
        const g0 = s < 1e-6 ? matGap / 2 : foldGap / 2;
        const g1 = s + p >= lenRun - 1e-6 ? matGap / 2 : foldGap / 2;
        const runSize = p - g0 - g1, crossSize = (along ? wz : wx) - matGap;
        const sx = along ? runSize : crossSize, sz = along ? crossSize : runSize;
        const mesh = new THREE.Mesh(panelGeo(sx, sz), matMats[i % matMats.length]);
        const runCenter = s + g0 + runSize / 2;
        mesh.position.set(along ? mx + runCenter : mx + wx / 2, matTop / 2, ctx.matsStart + (along ? mz + wz / 2 : mz + runCenter));
        mesh.receiveShadow = true;
        mats.add(mesh);
      }
    }
  }
  group.add(mats);

  // ---- Block wall (continues past both ends of the gym) -------------------
  const finish = WALL_FINISHES[cfg.wallFinish] || WALL_FINISHES.raw;
  const tex = cmuTextures();
  // Courses are laid so a full course finishes at the top of the wall (under the sill).
  const ry = blockTop / tex.tileH;
  const alignTop = (t) => {
    t.offset.y = Math.ceil(ry * 2) / 2 - ry;
    return t;
  };
  const face = std(finish.color, {
    map: alignTop(repeated(tex.map, fullLen / tex.tileW, ry)),
    bumpMap: alignTop(repeated(tex.bumpMap, fullLen / tex.tileW, ry)),
    bumpScale: 1.2,
    roughness: 0.95,
  });
  const plain = std(finish.color, { roughness: 0.95 });
  // BoxGeometry material order: +x, -x, +y, -y, +z (gym side), -z
  const blockWall = new THREE.Mesh(new THREE.BoxGeometry(fullLen, blockTop, wallT), [plain, plain, plain, plain, face, plain]);
  blockWall.position.set(L / 2, blockTop / 2, blockZ - wallT / 2);
  blockWall.receiveShadow = true;
  group.add(blockWall);
  cutaways.push({ objs: [blockWall], mats: [face, plain], normal: new THREE.Vector3(0, 0, -1), point: new THREE.Vector3(0, 0, blockZ) });

  // ---- Sewer line strapped to the block -----------------------------------
  const pipeR = ((cfg.pipeOdIn ?? 3.25) / 2) * IN;
  const pipeZ = blockZ + (cfg.pipeDepthIn ?? 6) * IN - pipeR; // its front is pipeDepthIn off the block
  // Measured: center height at each end of the gym; the pipe slopes between them.
  const yL = (cfg.sewerLeftIn ?? 73.75) * IN, yR = (cfg.sewerRightIn ?? 75.5) * IN;
  const pipeAt = (x) => yL + ((yR - yL) * x) / L;
  const pipeY = (yL + yR) / 2;
  ctx.band = {
    y0: Math.min(yL, yR) - pipeR - (cfg.pipeMarginBelowIn ?? 5) * IN,
    y1: Math.max(yL, yR) + pipeR + (cfg.pipeMarginAboveIn ?? 1.5) * IN,
    yL, yR,
  };
  const a0 = new THREE.Vector3(-EXT, pipeAt(-EXT), pipeZ), a1 = new THREE.Vector3(L + EXT, pipeAt(L + EXT), pipeZ);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(pipeR, pipeR, a0.distanceTo(a1), 24), std('#f4f4f1', { roughness: 0.35 }));
  pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a1.clone().sub(a0).normalize());
  pipe.position.copy(a0).lerp(a1, 0.5);
  pipe.castShadow = true;
  group.add(pipe);
  const strapMat = std('#b9bdc2', { metalness: 0.8, roughness: 0.35 });
  const bracketMat = std('#1e2024', { metalness: 0.4, roughness: 0.5 });
  const strapGeo = new THREE.TorusGeometry(pipeR + 0.15 * IN, 0.12 * IN, 6, 24);
  for (let x = -EXT + 2; x <= L + EXT - 1; x += 4) {
    const s = new THREE.Mesh(strapGeo, strapMat);
    s.scale.z = 4; // ¾" wide band
    s.rotation.y = Math.PI / 2;
    s.position.set(x, pipeAt(x), pipeZ);
    // Black standoff bracket: a channel bolted to the block running from the pipe top to ~4" below it,
    // with an arm out to the clamp ring.
    const y = pipeAt(x);
    const chanH = pipeR * 2 + 4 * IN;
    const chan = new THREE.Mesh(new THREE.BoxGeometry(1.6 * IN, chanH, 1.6 * IN), bracketMat);
    chan.position.set(x, y + pipeR - chanH / 2, blockZ + 0.8 * IN);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6 * IN, 1.2 * IN, pipeZ - blockZ - 1.6 * IN), bracketMat);
    arm.position.set(x, y - pipeR + 0.6 * IN, blockZ + 1.6 * IN + (pipeZ - blockZ - 1.6 * IN) / 2);
    group.add(s, chan, arm);
  }

  // ---- Sink drain (from the photos) -----------------------------------------
  // Drops from the joists just past the gym's left end, jogs right ~13" below the joists, drops,
  // then a 45° into a cleanout tee on the main. Same depth off the block as the main.
  ctx.drainBay = 0;
  if (cfg.sinkDrain) {
    const pvc = std('#f1efe8', { roughness: 0.4 });
    const fernco = std('#1b1c1f', { roughness: 0.6 });
    const r = (cfg.sinkOdIn ?? 2.375) * IN / 2;
    const tube = (a, b, rad, m) => {
      const dir = b.clone().sub(a);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, dir.length(), 20), m);
      t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      t.position.copy(a).lerp(b, 0.5);
      t.castShadow = true;
      group.add(t);
    };
    const P = (xIn, y) => new THREE.Vector3(xIn * IN, y, pipeZ);
    const dropX = cfg.sinkDropXIn ?? -8.5, teeX = cfg.sinkTeeXIn ?? 7;
    const x2 = teeX + 5.8;
    const jogY = H - (cfg.sinkJogBelowJoistsIn ?? 12.9) * IN;
    const y3 = jogY - 3.6 * IN;
    const mainTop = pipeAt(teeX * IN) + pipeR;
    const d = y3 - (mainTop + 1.5 * IN); // 45° run: equal drop and slide
    const e = P(x2 - d / IN, y3 - d);
    tube(P(dropX, H), P(dropX, jogY), r, pvc);
    tube(P(dropX, jogY), P(x2, jogY), r, pvc);
    tube(P(x2, jogY), P(x2, y3), r, pvc);
    tube(P(x2, y3), e, r, pvc);
    tube(e, P(teeX, pipeAt(teeX * IN)), r, pvc);
    for (const [a, b] of [[P(dropX, jogY + 2.5 * IN), P(dropX, jogY - r)], [P(dropX, jogY), P(dropX + 2.5, jogY)], [P(x2 - 2.5, jogY), P(x2, jogY)], [P(x2, jogY + r), P(x2, jogY - 2.5 * IN)]]) tube(a, b, r + 0.35 * IN, fernco);
    // Cleanout tee on the main, plug facing the room.
    const ty = pipeAt(teeX * IN);
    tube(P(teeX - 3.4, ty), P(teeX + 3.4, ty), pipeR + 0.25 * IN, pvc);
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(1.3 * IN, 1.3 * IN, 0.5 * IN, 20), pvc);
    plug.rotation.x = Math.PI / 2;
    plug.position.set(teeX * IN, ty, pipeZ + pipeR + 0.25 * IN);
    group.add(plug);
    ctx.drainBay = (x2 + r / IN + 0.35 + 1.5) * IN; // right edge of the drain + 1½" clearance
    ctx.cleanout = { x: teeX * IN, y: ty };
  }

  // ---- Framing: sill, rim, joists, subfloor -------------------------------
  const framing = new THREE.Group();
  framing.name = 'framing';
  const woodMap = woodTexture();
  const lumber = std('#d8b27e', { map: woodMap, roughness: 0.85 });
  const osb = std('#c9a46c', { roughness: 0.9 });

  const sill = new THREE.Mesh(new THREE.BoxGeometry(fullLen, 1.5 * IN, 5.5 * IN), lumber);
  sill.position.set(L / 2, blockTop + 0.75 * IN, blockZ - wallT + 2.75 * IN);
  framing.add(sill);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(fullLen, jd, 1.5 * IN), lumber);
  rim.position.set(L / 2, H + jd / 2, blockZ - wallT + 0.75 * IN);
  framing.add(rim);

  const zStart = blockZ - wallT + 1.5 * IN, zEnd = W + 1.5;
  const span = zEnd - zStart;
  const joistGeo = new THREE.BoxGeometry(jw, jd, span);
  const flangeGeo = new THREE.BoxGeometry(jw, 1.5 * IN, span);
  const webGeo = new THREE.BoxGeometry(0.375 * IN, jd - 3 * IN, span);
  for (const x of ctx.allJoistXs) {
    if (ctx.iJoist) {
      for (const y of [H + 0.75 * IN, H + jd - 0.75 * IN]) {
        const f = new THREE.Mesh(flangeGeo, lumber);
        f.position.set(x, y, zStart + span / 2);
        framing.add(f);
      }
      const web = new THREE.Mesh(webGeo, osb);
      web.position.set(x, H + jd / 2, zStart + span / 2);
      framing.add(web);
    } else {
      const j = new THREE.Mesh(joistGeo, lumber);
      j.position.set(x, H + jd / 2, zStart + span / 2);
      framing.add(j);
    }
  }
  // Subfloor: one-sided plane facing down, visible from inside, see-through from above.
  const ply = std('#d3b183', { map: repeated(woodMap, 2, 6), roughness: 0.9 });
  const sub = new THREE.Mesh(new THREE.PlaneGeometry(fullLen, zEnd - (blockZ - wallT)), ply);
  sub.rotation.x = Math.PI / 2;
  sub.position.set(L / 2, H + jd, (zEnd + blockZ - wallT) / 2);
  framing.add(sub);
  group.add(framing);

  // ---- Stud walls + plywood (see walls.js) --------------------------------
  const studLumber = std('#dcb983', { map: woodMap, roughness: 0.85 });
  const walls = buildWalls(cfg, ctx, studLumber);
  group.add(walls.framing, walls.sheets);
  ctx.wallFace = walls.wallFace; // where wall-mounted gear sits (plywood face when sheathed)

  // ---- Steel stanchions ------------------------------------------------------
  const steel = std('#4b5058', { metalness: 0.6, roughness: 0.45 });
  for (const c of ctx.columns) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, H, 24), steel);
    col.position.set(c.x, H / 2, c.z);
    col.castShadow = col.receiveShadow = true;
    const plateGeo = new THREE.BoxGeometry(0.5, 0.03, 0.5);
    const base = new THREE.Mesh(plateGeo, steel);
    base.position.set(c.x, 0.015, c.z);
    const cap = new THREE.Mesh(plateGeo, steel);
    cap.position.set(c.x, H - 0.015, c.z);
    group.add(col, base, cap);
  }
  ctx.sheets = walls.info;

  // ---- Light (no fixtures modeled) ----------------------------------------
  for (const fx of [0.25, 0.75]) {
    const pl = new THREE.PointLight('#fff1d6', 22, 0, 2);
    pl.position.set(L * fx, H - 0.25, W / 2);
    group.add(pl);
  }

  // ---- 1' grid -------------------------------------------------------------
  const gridPts = [];
  for (let x = 0; x <= L + 1e-6; x += 1) gridPts.push(x, 0, 0, x, 0, W);
  for (let z = 0; z <= W + 1e-6; z += 1) gridPts.push(0, 0, z, L, 0, z);
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
  const grid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 }));
  grid.position.y = matTop + 0.004;
  grid.visible = !!cfg.showGrid;
  group.add(grid);

  // ---- Dimensions ----------------------------------------------------------
  const dims = new THREE.Group();
  dims.name = 'dims';
  const dimMat = new THREE.LineBasicMaterial({ color: '#39414d' });
  const dim = (a, b, tick, text, cls = '') => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), T = new THREE.Vector3(...tick);
    const geo = new THREE.BufferGeometry().setFromPoints([A, B, A.clone().add(T), A.clone().sub(T), B.clone().add(T), B.clone().sub(T)]);
    dims.add(new THREE.LineSegments(geo, dimMat));
    dims.add(label(text, A.clone().lerp(B, 0.5), cls));
  };
  const off = 1.1;
  dim([0, matTop, W + off], [L, matTop, W + off], [0, 0, 0.25], fmtFtIn(L));
  dim([L + off, matTop, 0], [L + off, matTop, W], [0.25, 0, 0], fmtFtIn(W));
  dim([L + off, 0, W + off], [L + off, H, W + off], [0.25, 0, 0], `${fmtFtIn(H)} to joists<br><small>${fmtFtIn(ctx.drop)} clear above mats</small>`);
  if (cfg.leftWallFt > 0) dims.add(label(`${fmtFtIn(cfg.leftWallFt)} wall`, new THREE.Vector3(-studD / 2, H * 0.55, cfg.leftWallFt / 2), 'tag'));
  if (cfg.rightWallFt > 0) dims.add(label(`${fmtFtIn(cfg.rightWallFt)} wall`, new THREE.Vector3(L + studD / 2, H * 0.55, cfg.rightWallFt / 2), 'tag'));
  dims.add(label(`Back wall: 2x6 lower + upper walls · plywood ${fmtIn((cfg.pipeDepthIn ?? 6) + (cfg.pipeClearIn ?? 0.25))} off the block`, new THREE.Vector3(L * 0.3, H * 0.86, 0.1), 'tag'));
  dims.add(label(`No-screw band · ${fmtIn(ctx.band.y0 * 12)}–${fmtIn(ctx.band.y1 * 12)}`, new THREE.Vector3(L * 0.3, (ctx.band.y0 + ctx.band.y1) / 2, 0.1), 'tag bad'));
  if (ctx.cleanout) dims.add(label(`Cleanout · remove sheet 1 for access`, new THREE.Vector3(ctx.cleanout.x, ctx.cleanout.y - 0.45, 0.1), 'tag warn'));
  dims.add(label(`Sewer ${fmtIn(yL * 12)} ⟶ ${fmtIn(yR * 12)} to center`, new THREE.Vector3(L * 0.7, pipeAt(L * 0.7) + 0.35, pipeZ), 'tag warn'));
  dims.add(label(`${ctx.joistLabel} joists @ ${ctx.spacingIn}" o.c.`, new THREE.Vector3(L / 2, H + jd + 0.35, zEnd), 'tag'));
  dims.add(label(`${matCount} mats · ${mWid}'×${mLen}' × ${cfg.matThicknessIn}" · ${fmtFtIn(pw)} panels`, new THREE.Vector3(-0.2, matTop + 0.1, W + off), 'tag muted'));
  if (ctx.columns.length) {
    const c = ctx.columns[0];
    dims.add(label(`Stanchion · ${cfg.columnFromBlockIn}" from block`, new THREE.Vector3(c.x, H * 0.62, c.z), 'tag'));
    const cl = ctx.mats.clearance * 12;
    const fx = (ctx.columns[0].x + (ctx.columns[1]?.x ?? L)) / 2;
    dims.add(label(cl >= 0 ? `Mats clear stanchions by ${fmtIn(cl)}` : `Mats hit stanchions by ${fmtIn(-cl)}`,
      new THREE.Vector3(fx, matTop + 0.15, ctx.mats.front), cl >= 0 ? 'tag ok' : 'tag bad'));
  }
  setTreeVisible(dims, !!cfg.showDims);
  group.add(dims);

  // ---- Per-frame cutaway --------------------------------------------------
  const tmp = new THREE.Vector3();
  const xrayJoists = (on) => {
    if (lumber.transparent === on) return;
    for (const m of [lumber, osb, ply]) {
      m.transparent = on;
      m.opacity = on ? 0.28 : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  };

  function update(camera) {
    for (const c of cutaways) {
      const outside = tmp.subVectors(camera.position, c.point).dot(c.normal) > 0;
      const target = outside ? 0.12 : 1;
      for (const m of c.mats) {
        m.opacity += (target - m.opacity) * 0.25;
        const transparent = m.opacity < 0.99;
        if (m.transparent !== transparent) {
          m.transparent = transparent;
          m.needsUpdate = true;
        }
        m.depthWrite = m.opacity > 0.6;
      }
      for (const o of c.objs) o.visible = c.mats[0].opacity > 0.02;
    }
    xrayJoists(camera.position.y > H + jd + 0.05);
    walls.update(camera);
  }

  return { group, ctx, update, grid, dims, sheetAt: walls.sheetAt, applyRemoved: walls.applyRemoved };
}

export function setTreeVisible(obj, v) {
  obj.traverse((o) => {
    o.visible = v;
  });
}

function label(html, pos, cls) {
  const el = document.createElement('div');
  el.className = `dim-label ${cls}`;
  el.innerHTML = html;
  const o = new CSS2DObject(el);
  o.position.copy(pos);
  return o;
}
