// Generates plans/build-plans.html (schematics + build steps) from plans/plan-data.json,
// which is exported from the 3D model. Render to PDF with any Chromium (see README).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(here, 'plan-data.json'), 'utf8'));
const LY = data.layout;
const H = data.H; // 101
const L = data.L; // 240
const band = LY.band; // [67.125, 78.625]
const bayX = LY.back.bayX;
const y0 = LY.y0, y1 = LY.y1; // plywood bottom/top
const T = 1.5, D4 = 3.5, D6 = 5.5;
const JD = 9.25; // 2x10 joist depth
const GAP = 0.75; // 2x6 back to block
const PIPE_D = data.room.pipeDepthIn; // 6
const PIPE_R = data.room.pipeOdIn / 2;
const yL = data.band.yL, yR = data.band.yR;
const pipeY = (x) => yL + ((yR - yL) * x) / L;

// ---- formatting --------------------------------------------------------------
const FR = { 0: '', 0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.625: '⅝', 0.75: '¾', 0.875: '⅞' };
function inch(v, { feet = false } = {}) {
  const q = Math.round(v * 8) / 8;
  const neg = q < 0 ? '−' : '';
  const a = Math.abs(q);
  if (feet && a >= 12) {
    const f = Math.floor(a / 12);
    const r = a - f * 12;
    const w = Math.floor(r);
    return `${neg}${f}′-${w}${FR[r - w] ?? ''}″`;
  }
  const w = Math.floor(a);
  const fr = FR[a - w] ?? '';
  return `${neg}${w === 0 && fr ? '' : w}${fr}″`;
}

// ---- tiny SVG drawing kit (model units = inches) -------------------------------
let uid = 0;
class Draw {
  constructor({ x0, x1, y0, y1, flip = true, widthIn = 9.6, pad = 0 }) {
    Object.assign(this, { x0: x0 - pad, x1: x1 + pad, y0: y0 - pad, y1: y1 + pad, flip });
    this.W = this.x1 - this.x0;
    this.Hh = this.y1 - this.y0;
    this.k = this.W / widthIn; // model units per paper inch
    this.widthIn = widthIn;
    this.id = `d${uid++}`;
    this.out = [];
  }
  pt(p) { return (p / 72) * this.k; } // paper points -> model units
  X(x) { return x - this.x0; }
  Y(y) { return this.flip ? this.y1 - y : y - this.y0; }
  a(o = {}) {
    return Object.entries(o).map(([k, v]) => `${k}="${v}"`).join(' ');
  }
  rect(x, y, w, h, cls = 'lum', extra = {}) {
    const yy = this.flip ? this.Y(y + h) : this.Y(y);
    this.out.push(`<rect x="${this.X(x)}" y="${yy}" width="${w}" height="${h}" class="${cls}" ${this.a(extra)} style="stroke-width:${this.pt(0.6)}"/>`);
  }
  line(x1, y1, x2, y2, cls = 'ln', w = 0.6, extra = '') {
    this.out.push(`<line x1="${this.X(x1)}" y1="${this.Y(y1)}" x2="${this.X(x2)}" y2="${this.Y(y2)}" class="${cls}" style="stroke-width:${this.pt(w)};${extra}"/>`);
  }
  poly(pts, cls = 'ln', w = 0.6, closed = false, extra = '') {
    const d = pts.map(([x, y]) => `${this.X(x)},${this.Y(y)}`).join(' ');
    this.out.push(`<${closed ? 'polygon' : 'polyline'} points="${d}" class="${cls}" style="stroke-width:${this.pt(w)};${extra}"/>`);
  }
  circle(x, y, r, cls = 'ln', w = 0.6) {
    this.out.push(`<circle cx="${this.X(x)}" cy="${this.Y(y)}" r="${r}" class="${cls}" style="stroke-width:${this.pt(w)}"/>`);
  }
  text(x, y, s, { size = 7, anchor = 'middle', rot = 0, cls = 'tx', weight = 400, dy = 0 } = {}) {
    const X = this.X(x), Y = this.Y(y) + this.pt(dy);
    const tr = rot ? ` transform="rotate(${rot} ${X} ${Y})"` : '';
    this.out.push(`<text x="${X}" y="${Y}" class="${cls}" text-anchor="${anchor}" style="font-size:${this.pt(size)}px;font-weight:${weight}"${tr}>${s}</text>`);
  }
  tag(x, y, s, { size = 6.5, cls = 'tagbg' } = {}) {
    const w = this.pt(size) * 0.64 * s.replace(/<[^>]+>/g, '').length + this.pt(7);
    const h = this.pt(size) * 1.5;
    this.out.push(`<rect x="${this.X(x) - w / 2}" y="${this.Y(y) - h * 0.72}" width="${w}" height="${h}" rx="${h * 0.25}" class="${cls}"/>`);
    this.text(x, y, s, { size, cls: cls === 'tagbg3' ? 'tagtx3' : 'tagtx', weight: 600 });
  }
  // horizontal dimension between xa..xb at height y (offset already applied by caller)
  dimH(xa, xb, y, label, { ext = null, size = 6.5, above = true } = {}) {
    const t = this.pt(3);
    if (ext != null) {
      this.line(xa, ext, xa, y + (above ? t : -t) * (this.flip ? 1 : -1), 'dim', 0.4);
      this.line(xb, ext, xb, y + (above ? t : -t) * (this.flip ? 1 : -1), 'dim', 0.4);
    }
    this.line(xa, y, xb, y, 'dim', 0.5);
    for (const x of [xa, xb]) this.line(x - t * 0.7, y - t * 0.7 * (this.flip ? 1 : -1), x + t * 0.7, y + t * 0.7 * (this.flip ? 1 : -1), 'dim', 0.8);
    this.text((xa + xb) / 2, y, label, { size, dy: above ? -2.5 : size + 2, cls: 'dimtx' });
  }
  dimV(ya, yb, x, label, { ext = null, size = 6.5, right = true } = {}) {
    const t = this.pt(3);
    if (ext != null) {
      this.line(ext, ya, x + (right ? t : -t), ya, 'dim', 0.4);
      this.line(ext, yb, x + (right ? t : -t), yb, 'dim', 0.4);
    }
    this.line(x, ya, x, yb, 'dim', 0.5);
    for (const y of [ya, yb]) this.line(x - t * 0.7, y - t * 0.7 * (this.flip ? 1 : -1), x + t * 0.7, y + t * 0.7 * (this.flip ? 1 : -1), 'dim', 0.8);
    const midY = (ya + yb) / 2;
    this.text(x + (right ? this.pt(3) : -this.pt(3)), midY, label, { size, anchor: right ? 'start' : 'end', dy: size * 0.35, cls: 'dimtx' });
  }
  leader(x1, y1, x2, y2, label, { size = 6.5, anchor = 'start' } = {}) {
    this.line(x1, y1, x2, y2, 'lead', 0.5);
    this.circle(x1, y1, this.pt(1.2), 'dot', 0);
    this.text(x2 + (anchor === 'start' ? this.pt(2) : -this.pt(2)), y2, label, { size, anchor, dy: size * 0.35, cls: 'leadtx' });
  }
  svg() {
    const s = this.pt(4);
    const defs = `<defs>
      <pattern id="${this.id}-tr" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${s}" height="${s}" fill="#d9ead0"/><line x1="0" y1="0" x2="0" y2="${s}" stroke="#7aa76a" stroke-width="${this.pt(0.6)}"/></pattern>
      <pattern id="${this.id}-blk" width="${s * 2}" height="${s * 2}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${s * 2}" height="${s * 2}" fill="#dcd8d0"/><line x1="0" y1="0" x2="0" y2="${s * 2}" stroke="#a7a198" stroke-width="${this.pt(0.5)}"/></pattern>
      <pattern id="${this.id}-band" width="${s}" height="${s}" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="${s}" height="${s}" fill="#fde9e9"/><line x1="0" y1="0" x2="0" y2="${s}" stroke="#e8a3a3" stroke-width="${this.pt(0.6)}"/></pattern>
      <pattern id="${this.id}-con" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><rect width="${s}" height="${s}" fill="#ebe9e4"/><circle cx="${s / 2}" cy="${s / 2}" r="${this.pt(0.5)}" fill="#a9a59d"/></pattern>
    </defs>`;
    const css = `<style>
      #${this.id} .tr{fill:url(#${this.id}-tr);stroke:#4f7a43}
      #${this.id} .blk{fill:url(#${this.id}-blk);stroke:#7d776e}
      #${this.id} .band{fill:url(#${this.id}-band);stroke:none}
      #${this.id} .con{fill:url(#${this.id}-con);stroke:#8d8a83}
    </style>`;
    return `<svg id="${this.id}" class="dwg" viewBox="0 0 ${this.W} ${this.Hh}" style="width:${this.widthIn}in">${defs}${css}${this.out.join('')}</svg>`;
  }
}

// ---- A-1 FLOOR PLAN -------------------------------------------------------------
function floorPlan() {
  const bz = data.blockZ; // -6.25
  const d = new Draw({ x0: -44, x1: 300, y0: bz - 16, y1: 178, flip: false, widthIn: 9.6 });
  // block wall (extends past the gym)
  d.rect(-30, bz - 8, 298, 8, 'blk');
  d.text(120, bz - 3.2, '8″ CMU FOUNDATION WALL', { size: 6, cls: 'tx2', weight: 600 });
  // back wall framing zone & plywood
  d.rect(-D4, -D6, L + 2 * D4, D6, 'zone');
  for (const x of [...new Set([...LY.back.lower])]) d.rect(x - 0.75, -D6, T, D6, 'lum');
  for (const [a, b] of LY.back.backersLower) d.rect(a, bz, b - a, 3, 'tr');
  d.rect(0, 0, L, 0.75, 'ply');
  // side walls
  for (const s of LY.sides) {
    const x = s.key === 'left' ? -D4 : L;
    d.rect(x, 0, D4, s.len, 'zone');
    for (const z of s.studs) d.rect(x, z - 0.75, D4, T, 'lum');
    d.rect(s.key === 'left' ? 0 : L - 0.75, 0.75, 0.75, s.len - 0.75, 'ply');
  }
  // mats
  const colors = ['#2463c9', '#f2c230', '#cf3540', '#2e9e55'];
  for (let mx = 0; mx < L; mx += 120) for (let mz = 0; mz < 144; mz += 48) {
    for (let i = 0; i < 4; i++) d.rect(mx + i * 30 + 0.2, mz + 0.2, 29.6, 47.6, 'mat', { style: `fill:${colors[i]};fill-opacity:.22;stroke:${colors[i]}` });
    d.rect(mx, mz, 120, 48, 'matedge');
  }
  d.text(60, 140, 'MAT 4′ × 10′ (4 PANELS)', { size: 5.5, cls: 'tx2' });
  // stanchions
  for (const c of data.columns) d.circle(c.x, c.z, c.r, 'steel', 0.8);
  d.leader(data.columns[1].x + 1.4, data.columns[1].z + 1, 200, 168, '3″ STEEL STANCHIONS (×2)', { size: 6 });
  // sewer + drain (dashed, at 67–79″ / above)
  const pz = bz + PIPE_D - PIPE_R;
  d.line(-30, pz, 268, pz, 'pipe', 1.1, 'stroke-dasharray:6 3');
  d.text(250, pz - 1.6, 'SEWER (ABOVE)', { size: 5.5, cls: 'tx3', anchor: 'end' });
  d.circle(-8.5, pz, 1.2, 'pipe', 0.8);
  d.text(-8.5, pz - 2.4, 'SINK DRAIN', { size: 4.8, cls: 'tx3' });
  d.tag(data.cleanout.x + 2, 9, 'C.O.', { size: 5.5, cls: 'tagbg2' });
  // joist direction
  d.line(276, 110, 276, 134, 'arrow', 0.8);
  d.poly([[274, 130], [276, 135], [278, 130]], 'arrowhead', 0.8, true);
  d.text(276, 104, 'JOISTS', { size: 5.5, cls: 'tx3' });
  d.text(276, 141, '2x10 @ 16″', { size: 5.5, cls: 'tx3' });
  // dimensions
  d.dimH(0, L, 160, `20′-0″ BETWEEN SIDE WALLS (MATS 2 × 10′)`, { ext: 151, size: 6.5, above: false });
  d.dimV(0, 144, -26, `12′-0″ MATS`, { ext: -4, size: 6.5, right: false });
  d.leader(24, 0.4, -40, -12.5, '6¼″ BLOCK → BACK OF PLYWOOD', { size: 5.4 });
  d.dimV(bz, data.columns[0].z, 290, `152½″`, { ext: 162, size: 6 });
  d.text(290, 70, 'BLOCK → STANCHION', { size: 5, rot: -90, cls: 'tx3', dy: -3 });
  d.dimH(0, 80, 152, '80″', { ext: 146.25, size: 6 });
  d.dimH(80, 160, 152, '80″', { ext: 146.25, size: 6 });
  d.dimH(160, 240, 152, '80″', { ext: 146.25, size: 6 });
  d.leader(data.columns[0].x - 1.2, 144.6, 40, 168, '¾″ CLEAR: MATS TO STANCHION FACE', { size: 6, anchor: 'end' });
  d.dimV(0, 48, -12, `4′ LEFT WALL`, { size: 5.6, right: false });
  d.dimV(0, 96, 252, `8′ RIGHT WALL`, { size: 5.6 });
  d.tag(120, -10.2, 'BACK WALL: 2x6 LOWER + UPPER WALLS, BACKERS ON BLOCK', { size: 5.5 });
  d.text(28, -1.6, 'A', { size: 8, weight: 800, cls: 'cut' });
  d.line(28, -18, 28, 4, 'cutline', 1);
  return d.svg();
}

// ---- A-2 BACK WALL FRAMING ELEVATION ---------------------------------------------
function backElevation() {
  const d = new Draw({ x0: -34, x1: 272, y0: -16, y1: H + JD + 9, widthIn: 9.8 });
  // slab, block (as background) & joists
  d.rect(-14, -4, 276, 4, 'con');
  for (const x of LY.joists.filter((x) => x > -12 && x < 258)) d.rect(x - 0.75, H, T, JD, 'joist');
  d.line(-14, H + JD, 262, H + JD, 'ln', 0.8);
  d.text(250, H + JD + 3, 'SUBFLOOR', { size: 5, cls: 'tx3', anchor: 'end' });
  // band & pipe
  d.rect(-D4, band[0], L + 2 * D4, band[1] - band[0], 'band');
  const pts = [[-D4, pipeY(-D4) + PIPE_R], [L + D4, pipeY(L + D4) + PIPE_R], [L + D4, pipeY(L + D4) - PIPE_R], [-D4, pipeY(-D4) - PIPE_R]];
  d.poly(pts, 'pipefill', 0.7, true);
  // sink drain
  const dropX = data.room.sinkDropXIn, teeX = data.room.sinkTeeXIn;
  const x2 = teeX + 5.8, jogY = H - data.room.sinkJogBelowJoistsIn, y3 = jogY - 3.6;
  const mainTop = pipeY(teeX) + PIPE_R, dd = y3 - (mainTop + 1.5);
  d.poly([[dropX, H], [dropX, jogY], [x2, jogY], [x2, y3], [x2 - dd, y3 - dd], [teeX, pipeY(teeX)]], 'drain', 5.5);
  d.poly([[dropX, H], [dropX, jogY], [x2, jogY], [x2, y3], [x2 - dd, y3 - dd], [teeX, pipeY(teeX)]], 'drainin', 3.6);
  d.circle(teeX, pipeY(teeX), 1.4, 'co', 0.8);
  // plates
  d.rect(-D4, 0, L + 2 * D4, T, 'tr');
  d.rect(-D4, T, L + 2 * D4, T, 'lum');
  d.rect(-D4, band[0] - T, L + 2 * D4, T, 'lum');
  d.rect(bayX, band[1], L + D4 - bayX, T, 'lum');
  d.rect(-D4, H - 2 * T, L + 2 * D4, T, 'lum');
  d.rect(-D4, H - T, L + 2 * D4, T, 'lum');
  // backers then studs
  for (const [a, b] of LY.back.backersLower) d.rect(a, 2 * T, b - a, band[0] - T - 2 * T, 'tr');
  for (const [a, b] of LY.back.backersUpper) d.rect(a, band[1] + T, b - a, H - 2 * T - band[1] - T, 'tr');
  for (const x of LY.back.lower) d.rect(x - 0.75, 2 * T, T, band[0] - 3 * T, 'lum');
  for (const x of LY.back.upper) d.rect(x - 0.75, band[1] + T, T, H - 2 * T - band[1] - T, 'lum');
  // joist ties
  for (const x of LY.joists.filter((x) => x > -D4 + T && x < L + D4 - T)) {
    d.line(x - 0.35, H - 3, x - 0.35, H + 2.2, 'screw', 0.9);
    d.line(x + 0.35, H - 3, x + 0.35, H + 2.2, 'screw', 0.9);
  }
  // seams
  for (const x of LY.backSheetEdges.slice(1, -1)) {
    d.line(x, -3.5, x, H + JD + 2, 'seam', 0.6, 'stroke-dasharray:3 2');
    d.tag(x, H + JD + 4.6, `SEAM ${inch(x)}`, { size: 5.2, cls: 'tagbg3' });
  }
  // labels
  d.tag(130, band[1] - 2.2, `NO-SCREW BAND ${inch(band[0])}–${inch(band[1])}`, { size: 5.4, cls: 'tagbg2' });
  d.leader(5, 92, -16, 95, 'DRAIN BAY', { size: 5.2, anchor: 'end' });
  d.leader(teeX, pipeY(teeX) - 1.6, -16, 60, 'CLEANOUT', { size: 5.2, anchor: 'end' });
  d.leader(34.5, 40, 48, 30, 'BACKER (2× TREATED 2x4 FLAT)', { size: 5.2 });
  d.leader(64, 20, 80, 12, '2x6 STUD', { size: 5.2 });
  d.leader(36, H + 4, 44, H + 13.5, '2 GRK ¼×5″ + A35 AT EVERY JOIST', { size: 5.2 });
  // vertical dims (right)
  const ex = L + D4;
  const lv = [[0, T, 'treated'], [T, 2 * T, ''], [2 * T, band[0] - T, `lower studs ${inch(band[0] - 3 * T)}`], [band[0] - T, band[0], ''], [band[0], band[1], 'band'], [band[1], band[1] + T, ''], [band[1] + T, H - 2 * T, `upper ${inch(H - 2 * T - band[1] - T)}`], [H - 2 * T, H, 'dbl top']];
  d.dimV(0, band[0], 248, inch(band[0]), { ext: ex, size: 5.6 });
  d.dimV(band[0], band[1], 248, inch(band[1] - band[0]), { ext: ex, size: 5.6 });
  d.dimV(band[1], H, 248, inch(H - band[1]), { ext: ex, size: 5.6 });
  d.dimV(0, H, 262, `${inch(H)}`, { ext: 249, size: 5.6 });
  d.dimV(2 * T, band[0] - T, 238, inch(band[0] - 3 * T), { size: 5 });
  d.dimV(band[1] + T, H - 2 * T, 238, inch(H - 2 * T - band[1] - T), { size: 5 });
  // stud ordinate labels under the slab
  const all = LY.back.lower;
  for (const x of all) {
    d.line(x, -4, x, -6, 'dim', 0.4);
    d.text(x, -7.2, inch(x), { size: 4.4, rot: -90, anchor: 'end', cls: 'dimtx', dy: 1.4 });
  }
  d.text(-32, -9, 'STUD CENTERS →', { size: 5, anchor: 'start', cls: 'tx3' });
  d.text(-32, -13, '(from inside left corner)', { size: 4.6, anchor: 'start', cls: 'tx3' });
  void lv;
  return d.svg();
}

// ---- A-3 SECTION A: BACK WALL -----------------------------------------------------
function sectionA() {
  // horizontal = distance from block face (z'), vertical = height
  const d = new Draw({ x0: -18, x1: 42, y0: -9, y1: H + JD + 4, flip: true, widthIn: 2.9 });
  d.rect(-16, -5, 56, 5, 'con');
  d.rect(-8, 0, 8, H - 1.5, 'blk');
  d.rect(-8, H - 1.5, 5.5, 1.5, 'tr'); // sill
  d.rect(-16, H, 56, JD, 'joist');
  d.text(20, H + JD / 2 - 1, '2x10 JOIST', { size: 5.2, cls: 'tx2' });
  // backer (beside the stud: dashed outline)
  d.rect(0, 3, 3, band[0] - T - 3, 'trghost');
  d.rect(0, band[1] + T, 3, H - 2 * T - band[1] - T, 'trghost');
  // framing
  const z0 = GAP, z1 = GAP + D6;
  d.rect(z0, 0, D6, T, 'tr');
  d.rect(z0, T, D6, T, 'lum');
  d.rect(z0, 2 * T, D6, band[0] - 3 * T, 'lum');
  d.rect(z0, band[0] - T, D6, T, 'lum');
  d.rect(z0, band[1], D6, T, 'lum');
  d.rect(z0, band[1] + T, D6, H - 2 * T - band[1] - T, 'lum');
  d.rect(z0, H - 2 * T, D6, T, 'lum');
  d.rect(z0, H - T, D6, T, 'lum');
  // band (behind the pipe)
  d.rect(z0, band[0], D6, band[1] - band[0], 'band');
  // pipe
  const py = (yL + yR) / 2;
  d.circle(PIPE_D - PIPE_R, py, PIPE_R, 'pipefill', 0.8);
  d.rect(0, py - PIPE_R - 4, 1.6, PIPE_R * 2 + 4, 'steelfill');
  // plywood
  d.rect(z1, y0, 0.75, y1 - y0, 'ply');
  // mat
  d.rect(z1, 0, 30, 2, 'matsec');
  d.text(26, 0.6, 'MAT (2″) SLIDES UNDER PLYWOOD', { size: 4.6, cls: 'tx2' });
  // ties
  d.line(z0 + 2, H - 3, z0 + 2, H + 3, 'screw', 1);
  d.line(z0 + 3.5, H - 3, z0 + 3.5, H + 3, 'screw', 1);
  // dims
  d.dimH(-8, 0, -6.5, '8″', { size: 5 });
  d.dimH(0, z0, 44, '¾″', { size: 5 });
  d.dimH(z0, z1, 48, '5½″', { size: 5 });
  d.dimH(z1, z1 + 0.75, 44, '¾″', { size: 5 });
  d.text(z0 + 2.75, 36, '2x6', { size: 5, cls: 'tx3' });
  d.dimH(0, PIPE_D, py + 9, `${PIPE_D}″ PIPE`, { size: 5 });
  d.dimV(0, y0, 36, inch(y0), { ext: z1 + 0.75, size: 5 });
  d.dimV(y0, y1, 36, `96″ SHEET`, { ext: z1 + 0.75, size: 5 });
  d.dimV(band[0], band[1], -12, 'BAND', { ext: z0, size: 5, right: false });
  d.leader(1.5, 30, -12, 40, 'BACKER', { size: 4.8, anchor: 'end' });
  d.leader(PIPE_D - PIPE_R, py, 22, py + 14, '¼″ AIR', { size: 4.8 });
  d.leader(z0 + 2.75, H + 1, 22, H - 8, 'GRK ¼×5″ ×2', { size: 4.8 });
  return d.svg();
}

// ---- D-1 PLAN DETAIL: STUD + BACKER ------------------------------------------------
function planDetail() {
  const d = new Draw({ x0: -3, x1: 16, y0: -5.5, y1: 9.5, flip: false, widthIn: 2.9 });
  d.rect(-3, -5, 19, 5, 'blk');
  d.text(5, -2.2, 'CMU FACE SHELL', { size: 6, cls: 'tx2', weight: 600 });
  // backer layers (x 0..3.5), stud at 3.5..5
  d.rect(0, 0, 3.5, 1.5, 'tr');
  d.rect(0, 1.5, 3.5, 1.5, 'tr');
  d.rect(3.5, GAP, T, D6, 'lum');
  d.rect(-3, GAP + D6, 19, 0.75, 'ply');
  // Tapcon through layer 1 into block
  d.line(1.0, 1.5, 1.0, -1.75, 'tap', 2.2);
  d.line(1.0, 1.5, 1.0, -1.75, 'tapin', 0.8);
  // layer 2 -> layer 1 screw
  d.line(2.6, 3, 2.6, 0.25, 'screw', 1.6);
  // stud -> backer screws (2 rows)
  d.line(5, 1.15, 1.6, 1.15, 'screw', 1.6);
  d.line(5, 2.4, 1.6, 2.4, 'screw', 1.6);
  d.dimH(0, 3.5, 7.9, '3½″', { ext: 3, size: 5.6, above: false });
  d.dimV(0, 3, 13.4, '3″', { ext: 3.5, size: 5.4 });
  d.dimV(0, GAP, -2.2, '¾″', { ext: 3.5, size: 5.4, right: false });
  d.dimV(GAP, GAP + D6, 11.6, '5½″', { ext: 5, size: 5.4 });
  d.leader(1.0, -1.2, -2.6, -4.2, '¼×3¼″ TAPCON', { size: 5.2, anchor: 'start' });
  d.leader(5, 1.15, 6.6, 0.6, '#9×3″ ROW 1', { size: 5 });
  d.leader(5, 2.4, 6.6, 2.6, '#9×3″ ROW 2', { size: 5 });
  d.leader(4.25, 4.8, 6.6, 4.8, '2x6 STUD', { size: 5 });
  d.text(1.75, 4.2, '2¼″ OVERLAP', { size: 4.8, cls: 'tx3' });
  return d.svg();
}

// ---- D-2 BACKER FASTENING PATTERN ---------------------------------------------------
function backerPattern() {
  const d = new Draw({ x0: -8, x1: 14, y0: -2, y1: 36, flip: true, widthIn: 1.6 });
  for (let y = 0; y <= 32; y += 8) d.line(-8, y, 14, y, 'mortar', 0.7);
  d.text(-7.6, 4, 'BLOCK', { size: 5, anchor: 'start', cls: 'tx3' });
  d.text(-7.6, 1.2, 'COURSES', { size: 5, anchor: 'start', cls: 'tx3' });
  d.rect(0, 0, 3.5, 34, 'tr');
  d.rect(3.5, 0, 1.5, 34, 'lum');
  for (let i = 0, y = 4; y < 34; i++, y += 8) {
    const x = i % 2 ? 2.5 : 1.0;
    d.circle(x, y, 0.42, 'tapc', 0.6);
  }
  for (let i = 0, y = 8; y < 34; i++, y += 8) d.circle(i % 2 ? 1.0 : 2.5, y, 0.28, 'scr', 0.5);
  d.dimV(4, 12, 9, '8″', { ext: 3.5, size: 5.4 });
  d.leader(1.0, 4, -6, 13, 'TAPCON', { size: 5, anchor: 'start' });
  d.leader(2.5, 8, -6, 22, 'L2→L1 #9×3″', { size: 5, anchor: 'start' });
  d.text(5.6, 30, 'STUD', { size: 5, anchor: 'start', cls: 'tx3' });
  return d.svg();
}

// ---- D-3 JOIST TIE -----------------------------------------------------------------
function joistTie() {
  const d = new Draw({ x0: -10, x1: 34, y0: 92, y1: H + JD + 4, flip: true, widthIn: 3.0 });
  d.rect(-8, 92, 8, H - 1.5 - 92, 'blk');
  d.rect(-8, H - 1.5, 5.5, 1.5, 'tr');
  d.rect(-10, H, 32, JD, 'joist');
  d.rect(GAP, H - T, D6, T, 'lum');
  d.rect(GAP, H - 2 * T, D6, T, 'lum');
  d.rect(GAP, 92, D6, H - 2 * T - 92, 'lum');
  d.line(GAP + 2, H - 3, GAP + 2, H + 3.5, 'screw', 1.4);
  d.line(GAP + 3.6, H - 3, GAP + 3.6, H + 3.5, 'screw', 1.4);
  // A35 (shown on joist side + plate face)
  d.poly([[GAP + D6 + 0.1, H + 2.6], [GAP + D6 + 0.1, H - 1.6], [GAP + D6 + 1.4, H - 1.6]], 'a35', 1.6);
  d.leader(GAP + 2.8, H + 2.5, 12, H + 6.8, '2 GRK RSS ¼×5″ PER JOIST', { size: 5 });
  d.leader(GAP + D6 + 0.4, H + 1, 12, H + 1.6, 'SIMPSON A35 (12 SD #9×1½″)', { size: 5 });
  d.leader(GAP + 3, H - 2.2, 12, H - 5, 'DOUBLE 2x6 TOP PLATE', { size: 5 });
  d.dimV(H - 2 * T, H, -9, '3″', { ext: GAP, size: 5, right: false });
  return d.svg();
}

// ---- A-4 SIDE WALL ELEVATIONS ---------------------------------------------------------
function sideWall(s) {
  const len = s.len;
  const d = new Draw({ x0: -6, x1: len + 34, y0: -8, y1: H + 10, flip: true, widthIn: len > 60 ? 3.5 : 2.3 });
  d.rect(-6, -4, len + 32, 4, 'con');
  d.rect(0, 0, len, T, 'tr');
  d.rect(0, T, len, T, 'lum');
  d.rect(0, H - 2 * T, len, T, 'lum');
  d.rect(0, H - T, len, T, 'lum');
  for (const z of s.studs) d.rect(z - 0.75, 2 * T, T, H - 4 * T, 'lum');
  for (let z = 3.75; z <= len - 0.75 + 1e-6; z += 24) {
    const zz = Math.min(z, len - D4 / 2);
    d.rect(zz - 0.75, H, T, D4, 'lum');
    d.line(zz, H - 3, zz, H + 2, 'screw', 0.9);
  }
  d.text(len / 2, H + 6.5, 'LADDER BLOCKING @ 24″ (FLUSH WITH JOIST BOTTOMS)', { size: 5, cls: 'tx3' });
  d.dimH(0, len, -6.5, inch(len, { feet: true }), { size: 5.6 });
  d.dimV(2 * T, H - 2 * T, len + 6, `STUDS ${inch(H - 4 * T)}`, { ext: len, size: 5.4 });
  d.dimV(0, H, len + 27, inch(H), { ext: len + 7, size: 5.4 });
  d.text(-1, 50, 'BACK WALL', { size: 5, rot: -90, cls: 'tx3' });
  for (const z of s.studs) d.text(z, 6, inch(z), { size: 4.2, rot: -90, anchor: 'start', cls: 'dimtx', dy: 1.4 });
  return d.svg();
}

// ---- A-5 PLYWOOD LAYOUT ---------------------------------------------------------------
function screwPts(a, b) {
  const lower = LY.back.lower, upper = LY.back.upper;
  const near = (list, c) => list.some((s) => Math.abs(s - c) < 0.01);
  const all = [...new Set([...lower, ...upper])];
  const pts = [];
  for (const c of all) {
    if (c < a - 0.01 || c > b + 0.01) continue;
    const atEdge = Math.abs(c - a) < 1 || Math.abs(c - b) < 1;
    const x = Math.min(b - 0.375, Math.max(a + 0.375, c));
    for (let y = y0 + 3; y <= y1 - 2; y += atEdge ? 6 : 8) {
      if (y > band[0] - 0.25 && y < band[1] + 0.25) continue;
      if (y < band[0] && !near(lower, c)) continue;
      if (y > band[1] && !near(upper, c)) continue;
      pts.push([x, y]);
    }
  }
  const rows = [[2.625, -1e9], [band[0] - 0.75, -1e9], [band[1] + 0.75, bayX], [y1 - 0.375, -1e9]];
  for (const [y, xMin] of rows) for (let x = a + 4; x <= b - 2; x += 8) if (x > xMin + T) pts.push([x, y]);
  return pts;
}
function plyLayout() {
  const d = new Draw({ x0: -8, x1: 256, y0: -14, y1: H + 6, flip: true, widthIn: 9.4 });
  d.rect(-8, -4, 264, 4, 'con');
  d.rect(-D4, H - 2 * T, L + 2 * D4, 2 * T, 'lum');
  const edges = LY.backSheetEdges;
  let total = 0;
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i], b = edges[i + 1];
    d.rect(a + 0.0625, y0, b - a - 0.125, y1 - y0, 'ply');
    const pts = screwPts(a, b);
    total += pts.length;
    for (const [x, y] of pts) d.circle(x, y, 0.45, 'scrdot', 0);
    d.text((a + b) / 2, 52, `${i + 1}`, { size: 22, weight: 800, cls: 'sheetno' });
    d.text((a + b) / 2, 44, i === edges.length - 2 ? 'RIP TO FIT (≈47½″)' : '48″ × 96″', { size: 5.6, cls: 'tx2' });
  }
  d.rect(0, band[0], L, band[1] - band[0], 'band');
  d.rect(0, band[1], bayX, H - 2 * T - band[1], 'band');
  d.tag(120, (band[0] + band[1]) / 2 + 1.8, 'NO SCREWS · NO HOLDS · NO BOLTS', { size: 5.6, cls: 'tagbg2' });
  d.tag(bayX / 2 + 3, 90, 'DRAIN BAY', { size: 4.8, cls: 'tagbg2' });
  d.dimV(0, y0, 250, inch(y0), { ext: L, size: 5.4 });
  d.dimV(y0, y1, 250, '96″', { ext: L, size: 5.4 });
  d.dimV(y1, H, 250, inch(H - y1), { ext: L, size: 5.4 });
  d.text(120, -10.5, `Back wall: ${total} screws · #9 × 2″ flat head, countersunk · 6″ on edges · 8″ field and plates · ⅜″ from sheet edges`, { size: 6, cls: 'tx2' });
  return { svg: d.svg(), total };
}

// ---- A-6 PLATE SPLICE LAYOUT ------------------------------------------------------------
function plates() {
  const rows = [
    ['Top plate, upper layer (against joists)', -D4, L + D4, [48, 144], '93″ precut + 2 × 2x6 × 10′'],
    ['Top plate, lower layer', -D4, L + D4, [96, 192], '2 × 2x6 × 10′ + 93″ precut'],
    ['Upper wall bottom plate', bayX, L + D4, [48, 144], '93″ precut + 2 × 2x6 × 10′'],
    ['Lower wall top plate', -D4, L + D4, [96, 192], '2 × 2x6 × 10′ + 93″ precut'],
    ['2nd bottom plate', -D4, L + D4, [48, 144], '93″ precut + 2 × 2x6 × 10′'],
    ['Bottom plate (TREATED, on sill seal)', -D4, L + D4, [96, 192], '2 × treated 2x6 × 10′ + treated 2x6 × 8′'],
  ];
  const d = new Draw({ x0: -110, x1: 262, y0: -12, y1: rows.length * 11 + 4, flip: true, widthIn: 9.8 });
  rows.forEach(([name, a, b, splices, stock], i) => {
    const y = (rows.length - 1 - i) * 11;
    const cuts = [a, ...splices, b];
    for (let k = 0; k < cuts.length - 1; k++) {
      d.rect(cuts[k] + 0.25, y, cuts[k + 1] - cuts[k] - 0.5, 5, i === rows.length - 1 ? 'tr' : 'lum');
      d.text((cuts[k] + cuts[k + 1]) / 2, y + 1.2, inch(cuts[k + 1] - cuts[k], { feet: true }), { size: 5.2, cls: 'dimtx' });
    }
    for (const s of splices) {
      d.line(s, y - 1.5, s, y + 6.5, 'splice', 1.2);
      d.text(s, y + 7.6, `splice @ ${inch(s)}`, { size: 4.6, cls: 'tx3' });
    }
    d.text(-108, y + 1.5, name, { size: 5.6, anchor: 'start', cls: 'tx2', weight: 600 });
    d.text(-108, y - 3.4, stock, { size: 4.8, anchor: 'start', cls: 'tx3' });
  });
  d.text(76, -9, 'x = 0 at the inside face of the left wall · every splice lands between a doubled stud pair · adjacent layers offset 48″ · no board over 10′', { size: 5.4, cls: 'tx3' });
  return d.svg();
}

// ---- tables -------------------------------------------------------------------------
const S = data.sheets;
const upperBackerLen = H - 2 * T - band[1] - T;
const lowerBackerLen = band[0] - T - 2 * T;
const cut = [
  ['Back wall: lower studs (2x6)', LY.back.lower.length, inch(band[0] - 3 * T), 'From 2x6 × 93″; offcut → upper stud'],
  ['Back wall: upper studs (2x6)', LY.back.upper.length, inch(H - 2 * T - band[1] - T), ''],
  ['Lower backer pieces (treated 2x4, flat)', S.lowerBackers * 2, inch(lowerBackerLen), `${S.lowerBackers} backers × 2 layers`],
  ['Upper backer pieces (treated 2x4, flat)', S.upperBackers * 2, inch(upperBackerLen), `${S.upperBackers} backers × 2 layers (none in the drain bay)`],
  ['Side wall studs (2x4)', LY.sides.reduce((n, s) => n + s.studs.length, 0), inch(H - 4 * T), 'From 104⅝″ precuts'],
  ['Side wall plates (2x4)', 4 + 4, '48″ (left) · 96″ (right)', 'Treated + 2nd bottom, double top, per wall'],
  ['Ladder blocking (2x4 flat)', S.ladder, '≈14½″', 'Measure between joists'],
  ['Back plywood sheets', 5, '48″ × 96″', 'Rip sheet 5 to fit (≈47½″)'],
  ['Left wall sheet', 1, '47¼″ × 96″', 'Butts the back-wall sheet'],
  ['Right wall sheets', 2, '47¼″ + 48″ × 96″', ''],
];
const fasteners = [
  ['Treated bottom plates → slab', 'Tapcon ¼″ × 3¾″ hex', '24″ o.c., 6″ from each end, through sill sealer'],
  ['2nd bottom plate → treated plate', '#9 × 3″ exterior', '12″ o.c., staggered'],
  ['Backer layer 1 → block', 'Tapcon ¼″ × 3¼″ hex', '8″ o.c., alternating 1″ / 2½″ from the backer edge, 4″ from ends; block face only, 1″+ from mortar joints'],
  ['Backer layer 2 → layer 1', '#9 × 3″ exterior', '8″ o.c., staggered, offset 4″ from the Tapcons'],
  ['2x6 stud → backer', '#9 × 3″ exterior', '2 rows (1¼″ and 2½″ from block), 8″ o.c. each, staggered'],
  ['Stud → plates', '#9 × 3″ exterior', '2 per end through the plate (or toe-screwed where you can\'t)'],
  ['Seam partner → its twin', '#9 × 3″ exterior', '2 rows, 8″ o.c., staggered, from the partner\'s open face'],
  ['Double top plate layers', '#9 × 3″ exterior', '12″ o.c., staggered; splices 48″+ apart'],
  ['Top plate → each joist', 'GRK RSS ¼″ × 5″ + Simpson A35', '2 screws + 1 clip (6 SD #9 × 1½″ per leg) at all 16 joists'],
  ['Ladder block → joists', '#9 × 3″ exterior', '2 per end, through the joist into the block end'],
  ['Side top plate → ladder block', 'GRK RSS ¼″ × 5″', '2 per block'],
  ['Side wall end stud → back wall end stud', '#9 × 3″ exterior', '4, spread over the height'],
  ['Plywood → framing', '#9 × 2″ flat head, countersunk', '6″ on edges, 8″ field and plates, ⅜″ from edges. None in the band or drain bay'],
];

// ---- page assembly -----------------------------------------------------------------------
const ply = plyLayout();
const tb = (no, title, scale = 'NOT TO SCALE · BUILD FROM DIMENSIONS') =>
  `<div class="tb"><div class="tbno">${no}</div><div class="tbt">${title}</div><div class="tbs">${scale}</div><div class="tbp">KID GYM WALLS · REV 6</div></div>`;
const table = (head, rows) =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;

const steps = [
  ['0', 'Prep & verify', '½ day', [
    'Ask your building department whether this needs a permit or framing inspection, and what fireblocking they want behind a furred wall.',
    'Confirm the numbers the plan depends on: floor to joists (101″), sewer front 6″ off the block, centers 73¾″ (left) and 75½″ (right), stanchion centers 152½″ from the block.',
    '<b>Measure the cleanout plug face</b>. It must sit behind 6¼″ from the block. Note the cleanout\'s exact distance from the left end; the plan assumes ~7″.',
    'Look at the stanchion bases. If a plate sits on top of the slab, the mats need a notch there.',
    'Inspect the block: tap for hollow or loose faces, note hairline cracks, check for damp spots. Fix any water issue before covering it.',
    'Move the gas line, wiring and anything else under the joists <b>off the back-wall top plate line</b> (¾″–6¼″ off the block) and the side-wall lines.',
    'Order the 8 Menards sheets for pickup. Buy Lowe\'s materials per the shopping list. Rent or borrow a rotary hammer (about 225 masonry holes).',
  ]],
  ['1', 'Layout', '½ day', [
    'Snap two lines on the slab along the block: <b>¾″</b> off the block (back of the 2x6 framing) and <b>6¼″</b> off (back of the plywood, where the mats stop).',
    'Mark the inside faces of the side walls 20′-0″ apart, square to the block, and snap the 4′ and 8′ side wall lines.',
    'From the inside left corner, mark every stud center on the slab and up the block (sheet A-2). Mark the seam pairs at 48, 96, 144 and 192″.',
    'With a laser, mark heights on the block: 3″, 65⅝″, <b>67⅛″ and 78⅝″ (the no-screw band)</b>, 80⅛″ and 98″. Mark the drain bay (0 to 15⅞″ above the band).',
    'Mark every mortar joint near a backer location, so Tapcons stay 1″+ off them.',
    'Mark joist centers on the block top and on the slab line below them.',
  ]],
  ['2', 'Bottom plates', '½ day', [
    'Cut the treated 2x6 bottom plate (splices at 96″ and 192″, sheet A-4). Lay sill sealer, set the plate on the ¾″ line.',
    'Drill 3/16″ through the plate into the slab, 24″ o.c. and 6″ from ends. Vacuum each hole. Drive ¼″ × 3¾″ Tapcons snug.',
    'Lay the 2nd (untreated) 2x6 on top, splices at 48″ and 144″, and screw it down with #9 × 3″ at 12″ staggered.',
  ]],
  ['3', 'Lower backers', '1 day', [
    `Cut ${S.lowerBackers * 2} treated 2x4 pieces at 62⅝″ (2 per backer, ${S.lowerBackers} backers). Each doubled seam pair gets ONE backer, on the outside of its first stud.`,
    'Hold layer 1 flat on the block beside each stud mark (sheet A-2 shows which side). Bottom on the 2nd plate, top at 65⅝″.',
    'Drill through the wood and 1¾″ into the block with the 3/16″ bit, every 8″, alternating 1″ and 2½″ from the edge (detail D-2). Vacuum. Drive ¼″ × 3¼″ hex Tapcons snug. If one spins, move 2″ and redrill.',
    'Screw layer 2 onto layer 1 with #9 × 3″ every 8″, between the Tapcons.',
  ]],
  ['4', 'Lower wall', '1 day', [
    'Cut 22 studs at 62⅝″ from 2x6 × 93″ (keep the offcuts for upper studs).',
    'Stand each stud that has a backer beside it, back face on the ¾″ line, plumb. Screw through the stud into the backer from its open face: 2 rows at 8″, staggered (detail D-1).',
    '<b>Seam pairs:</b> finish the first stud\'s backer screws BEFORE setting its partner (the partner covers the face you drive from). Then set the partner tight against it and screw it into its twin from its own open face: #9 × 3″, 2 rows at 8″, staggered. Set the two end studs last.',
    'Set the lower top plate on the studs (top at 67⅛″, splices at 96″ and 192″). Screw down into every stud and into the top of each backer.',
    '<b>Check:</b> plumb, straight, and 6¼″ from block to the front of every stud.',
  ]],
  ['5', 'Top plates & joist ties', '½ day', [
    'Assemble the double 2x6 top plate on the floor (lower layer splices at 96″ and 192″, upper at 48″ and 144″), screwed at 12″.',
    'Lift it tight to the joists. Align it to the ¾″ / 6¼″ lines with a laser or plumb bob from the bottom plate.',
    'At every joist: 2 GRK RSS ¼″ × 5″ up through both layers into the joist, plus one A35 clip from the plate face to the joist side (sheet D-3). That\'s 16 joists.',
  ]],
  ['6', 'Upper wall', '1 day', [
    `Cut ${S.upperBackers * 2} treated pieces at 17⅞″ and Tapcon/screw the ${S.upperBackers} upper backers like step 3, between 80⅛″ and 98″. <b>None in the drain bay</b>.`,
    'Cut 21 upper studs at 17⅞″. Set the backed studs first and screw each to its backer (2 rows), then the partners screwed to their twins, as in step 4. Toe-screw all of them up into the top plate. The first stud past the drain bay is doubled.',
    'Fit the upper bottom plate under the studs at 78⅝″, from 15⅞″ to the right end (splices at 48″ and 144″). Screw up into every stud and the bottom of each backer.',
  ]],
  ['7', 'Side walls', '1 day', [
    'Install flat 2x4 ladder blocking between the two joists over each side wall, every 24″, flush with the joist bottoms (2 left, 4 right). Screw through the joists into the block ends.',
    'Screw the double 2x4 top plate up into each block with 2 GRK ¼″ × 5″.',
    'Treated 2x4 bottom plate on sill sealer, Tapcons ¼″ × 3¾″ at 24″. 2nd plate on top.',
    'Cut studs to ~95″ (measure each) and set them per sheet A-4, doubled at the 48″ seam on the right wall.',
    'Screw each side wall\'s end stud to the back wall\'s end stud with 4 × #9 × 3″.',
  ]],
  ['8', 'Close-in checks', '½ day', [
    'Fireblocking: fill the ¾″ gap behind the studs with fireblock foam at the top plate and at two studs (~7′ and ~14′), plus anything your inspector asks for.',
    '<b>Photograph every bay</b> with a tape in the shot, especially the pipe band and drain bay, before any plywood goes on.',
    'Lay the mats in: they should butt the framing with ~¾″ to spare at the stanchions.',
    'Get your framing inspection here, if you have one.',
  ]],
  ['9', 'Plywood', '1–2 days', [
    'Pick sheets for face quality. Rip the left sheet and the first right sheet to 47¼″. Measure for back sheet 5 and rip to fit.',
    'Ease every edge with the 220 sponge and seal edges with wipe-on poly. Mark the no-screw band on the back of each back-wall sheet.',
    'If you want climbing holds, lay out and install T-nuts now from the back. Keep them 1½″+ off studs and <b>out of the band and drain bay</b>.',
    'Hang back sheets 1→5 on 2½″ spacers, ⅛″ seam gaps. Countersink and drive #9 × 2″ per sheet A-5. Then the side walls.',
    'Pull the spacers. Slide the mats under the plywood edge.',
  ]],
  ['10', 'Finish & test', '½ day', [
    'Walk every sheet and check that no screw is in the band. Fill nothing: screws stay removable.',
    'Mount holds and any hanging gear (gear goes into blocking spanning 2+ studs, per its own instructions).',
    'Load test gradually: one adult hanging, then two, while watching the backers and the joint at the band for movement.',
    'Keep the A-2 and A-5 sheets with the house. They show where the pipe is if anyone ever drills.',
  ]],
];

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Kid Gym Walls: Build Plans</title>
<style>
@page { size: Letter landscape; margin: 0.4in 0.45in; }
* { box-sizing: border-box; }
body { font-family: -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #1d2330; font-size: 9pt; line-height: 1.35; margin: 0; }
.page { break-after: page; position: relative; }
.page > h2 { padding-right: 3.3in; min-height: 0.72in; }
.cover > h1 { padding-right: 3.3in; }
.page:last-child { break-after: auto; }
h1 { font-size: 22pt; margin: 0 0 4px; letter-spacing: -0.01em; }
h2 { font-size: 13pt; margin: 0 0 6px; }
h3 { font-size: 10pt; margin: 8px 0 3px; }
.sub { color: #5d6573; font-size: 9pt; }
.tb { position: absolute; right: 0; top: -2px; display: grid; grid-template-columns: auto auto; gap: 0 10px; border: 1.5px solid #1d2330; padding: 4px 8px; font-size: 7.5pt; background: #fff; }
.tbno { font-size: 13pt; font-weight: 800; grid-row: span 2; align-self: center; }
.tbt { font-weight: 700; } .tbs, .tbp { color: #5d6573; } .tbp { grid-column: 2; }
.dwg { display: block; margin: 2px auto 0; overflow: visible; }
.row { display: flex; gap: 16px; align-items: flex-start; }
.col { flex: 1; }
table { border-collapse: collapse; width: 100%; font-size: 8pt; }
th { text-align: left; font-size: 7pt; text-transform: uppercase; letter-spacing: 0.04em; color: #5d6573; border-bottom: 1.5px solid #1d2330; padding: 3px 4px; }
td { border-bottom: 1px solid #e6e9ed; padding: 3px 4px; vertical-align: top; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 7.5pt; color: #3a4250; margin-top: 4px; }
.sw { display: inline-block; width: 14px; height: 9px; border: 1px solid #555; vertical-align: -1px; margin-right: 4px; }
.steps { columns: 2; column-gap: 22px; }
.step { break-inside: avoid; margin-bottom: 8px; }
.step h3 { display: flex; gap: 8px; align-items: baseline; margin: 0 0 2px; }
.step .n { background: #1d2330; color: #fff; border-radius: 4px; padding: 0 6px; font-size: 9pt; }
.step .t { color: #5d6573; font-weight: 500; font-size: 8pt; margin-left: auto; }
.step ol { margin: 2px 0 0; padding-left: 18px; } .step li { margin: 1.5px 0; }
.callout { background: #fdeeee; border: 1px solid #f2b8b8; border-radius: 6px; padding: 6px 9px; font-size: 8.4pt; margin-top: 6px; }
.callout.blue { background: #eef4fd; border-color: #c4d7f3; }
.cover img { width: 100%; border-radius: 8px; border: 1px solid #dfe3e8; }
.toc td:first-child { font-weight: 700; width: 60px; }
/* drawing classes */
.lum { fill: #f3dfb8; stroke: #8a6a3a; }
.joist { fill: #ead3a6; stroke: #8a6a3a; }
.ply { fill: #f8ecd2; stroke: #b08a4a; }
.zone { fill: #faf6ee; stroke: #c9b896; stroke-dasharray: 2 1; }
.trghost { fill: none; stroke: #4f7a43; stroke-dasharray: 1.5 1; }
.mat { } .matedge { fill: none; stroke: #39414d; }
.matsec { fill: #c6d6f2; stroke: #2463c9; }
.steel { fill: #6b7280; stroke: #374151; } .steelfill { fill: #2b2d31; stroke: none; }
.pipe { fill: none; stroke: #7c8591; } .pipefill { fill: #ffffff; stroke: #6b7280; }
.drain { fill: none; stroke: #6b7280; stroke-linejoin: round; } .drainin { fill: none; stroke: #ffffff; stroke-linejoin: round; }
.co { fill: #fff; stroke: #b45309; }
.ln { fill: none; stroke: #39414d; }
.dim { stroke: #2463c9; fill: none; } .dimtx { fill: #1d4fa3; font-variant-numeric: tabular-nums; }
.lead { stroke: #39414d; } .dot { fill: #39414d; } .leadtx { fill: #1d2330; }
.tx { fill: #1d2330; } .tx2 { fill: #39414d; } .tx3 { fill: #6b7280; }
.tagbg { fill: #1d2330; } .tagbg2 { fill: #c62f3a; } .tagbg3 { fill: #ffffff; stroke: #1d2330; stroke-width: .3; }
.tagtx { fill: #fff; } .tagtx2 { fill: #fff; } .tagtx3 { fill: #1d2330; }
#x .tagbg3 + text { fill: #1d2330; }
.screw { stroke: #374151; } .tap { stroke: #1e40af; } .tapin { stroke: #93c5fd; }
.tapc { fill: #1e40af; stroke: #fff; } .scr { fill: #374151; stroke: none; } .scrdot { fill: #374151; }
.seam { stroke: #b45309; } .splice { stroke: #c62f3a; }
.mortar { stroke: #c9c4bb; } .a35 { fill: none; stroke: #6b7280; }
.sheetno { fill: #d7bd8c; } .cutline { stroke: #c62f3a; stroke-dasharray: 4 2; } .cut { fill: #c62f3a; }
.arrow { stroke: #6b7280; } .arrowhead { fill: #6b7280; stroke: #6b7280; }
</style></head><body>

<div class="page cover">
  <h1>Basement Kid Gym Walls: Build Plans</h1>
  <div class="sub">Schematics and build sequence · rev 6 · generated from the 3D planner model · pairs with <i>Kid-Gym-Shopping-List.pdf</i></div>
  <div class="row" style="margin-top:10px">
    <div class="col" style="flex:1.35"><img src="framing.png" alt="3D model of the framing with two sheets removed"/></div>
    <div class="col">
      <h3>What you're building</h3>
      <ul style="margin:2px 0 0;padding-left:16px">
        <li><b>Back wall (20′-7″):</b> two 2x6 walls, a lower one to 67⅛″ and an upper one from 78⅝″ to the joists at 101″. <b>Every stud (one per doubled pair) is sistered to a treated 2x4 backer Tapconned to the block</b> every 8″. The top plate is screwed to every joist.</li>
        <li><b>No-screw band 67⅛″–78⅝″:</b> the sewer line sits ¼″ behind the plywood. Only plywood crosses it.</li>
        <li><b>Side walls:</b> 4′ (left) and 8′ (right) 2x4 walls, full height, tied to ladder blocking and to the back wall.</li>
        <li><b>Plywood:</b> 8 full sheets of ¾″ UV birch, 2½″ off the slab so the mats slide under. Screwed only, so every sheet comes off.</li>
      </ul>
      <h3>Drawing index</h3>
      <table class="toc">
        <tr><td>A-1</td><td>Floor plan</td></tr>
        <tr><td>A-2</td><td>Back wall framing elevation + stud layout</td></tr>
        <tr><td>A-3</td><td>Section A (back wall) · D-1 stud/backer plan detail · D-2 backer fastening · D-3 joist tie</td></tr>
        <tr><td>A-4</td><td>Side wall elevations · plate splice layout</td></tr>
        <tr><td>A-5</td><td>Plywood layout &amp; screw pattern</td></tr>
        <tr><td>S-1</td><td>Cut list &amp; fastener schedule</td></tr>
        <tr><td>B-1/B-2</td><td>Build sequence (11 phases)</td></tr>
      </table>
      <div class="callout"><b>Never drill or screw into the band (67⅛″–78⅝″) or the drain bay (left 15⅞″ above the band).</b> The pipes are ¼″ behind the plywood.</div>
    </div>
  </div>
  ${tb('00', 'COVER')}
</div>

<div class="page">
  <h2>A-1 · Floor plan</h2>
  ${floorPlan()}
  <div class="legend">
    <span><span class="sw" style="background:#f3dfb8"></span>Framing</span>
    <span><span class="sw" style="background:#d9ead0"></span>Treated (backers, bottom plates)</span>
    <span><span class="sw" style="background:#f8ecd2"></span>¾″ birch plywood</span>
    <span><span class="sw" style="background:#dcd8d0"></span>CMU block</span>
    <span>— — sewer line (above, at 67–79″)</span>
  </div>
  ${tb('A-1', 'FLOOR PLAN')}
</div>

<div class="page">
  <h2>A-2 · Back wall framing elevation (seen from the room, plywood off)</h2>
  ${backElevation()}
  <div class="legend">
    <span><span class="sw" style="background:#f3dfb8"></span>2x6 studs &amp; plates</span>
    <span><span class="sw" style="background:#d9ead0"></span>Treated: bottom plate and backers (2 × 2x4 flat, Tapconned)</span>
    <span><span class="sw" style="background:#fde9e9"></span>No-screw band</span>
    <span>Dashed orange: plywood seams (doubled studs)</span>
    <span>Ticks at top: 2 GRK + A35 at each joist</span>
  </div>
  <div class="row" style="margin-top:6px;gap:10px">
    <div class="col">${table(['Lower wall stud centers (x from inside left corner)'], [[LY.back.lower.map((x) => inch(x)).join(' · ')]])}</div>
    <div class="col">${table(['Upper wall stud centers'], [[LY.back.upper.map((x) => inch(x)).join(' · ')]])}</div>
  </div>
  <div class="legend" style="margin-top:2px">x = −2¾″ and 242¾″ are the end studs behind the side walls. Pairs straddling 48 / 96 / 144 / 192″ are the doubled seam studs (one backer per pair; the partner screws to its twin). Backer left edges: ${LY.back.backersLower.map(([a]) => inch(a)).join(', ')} (lower), and the same right of the drain bay for the upper wall.</div>
  ${tb('A-2', 'BACK WALL FRAMING ELEVATION')}
</div>

<div class="page">
  <h2>A-3 · Section &amp; details</h2>
  <div class="row" style="margin-top:-0.38in">
    <div class="col" style="flex:0 0 3.3in"><h3>Section A: back wall at a stud</h3>${sectionA()}</div>
    <div class="col">
      <h3>D-1 · Stud + backer (plan view)</h3>${planDetail()}
      <div class="row" style="margin-top:6px">
        <div class="col" style="flex:0 0 2.1in"><h3>D-2 · Backer fastening</h3>${backerPattern()}</div>
        <div class="col"><h3>D-3 · Joist tie (section)</h3>${joistTie()}</div>
      </div>
      <div class="callout blue">The load path is plywood → studs → screws (sideways) → backers → ¼″ Tapcons → block. Each ¼″ Tapcon is rated 105 lb pull-out / 180 lb shear in normal-weight block (ITW ESR-1671). A lower stud with 8 Tapcons ≈ 840 lb allowable pull-out, before the joist ties.</div>
    </div>
  </div>
  ${tb('A-3', 'SECTION &amp; DETAILS')}
</div>

<div class="page">
  <h2>A-4 · Side wall elevations (seen from inside the gym)</h2>
  <div class="row">
    <div class="col"><h3>Left wall, 4′</h3>${sideWall(LY.sides.find((s) => s.key === 'left'))}</div>
    <div class="col" style="flex:1.5"><h3>Right wall, 8′</h3>${sideWall(LY.sides.find((s) => s.key === 'right'))}</div>
  </div>
  <h3 style="margin-top:8px;font-size:12pt">Plate splice layout (back wall)</h3>
  ${plates()}
  ${tb('A-4', 'SIDE WALLS · PLATES')}
</div>

<div class="page">
  <h2>A-5 · Back wall plywood layout &amp; screw pattern (seen from the room)</h2>
  ${ply.svg}
  <div class="row" style="margin-top:6px">
    <div class="col">${table(['Sheet', 'Wall', 'Size', 'Notes'], [
      ['1', 'Back', '48″ × 96″', 'Left-most. <b>Remove this sheet for cleanout access.</b>'],
      ['2–4', 'Back', '48″ × 96″', 'Seams on doubled studs at 48 / 96 / 144 / 192″'],
      ['5', 'Back', '≈47½″ × 96″', 'Measure and rip to fit (⅛″ gaps add up)'],
      ['L1', 'Left', '47¼″ × 96″', 'Butts the face of back sheet 1'],
      ['R1 / R2', 'Right', '47¼″ / 48″ × 96″', 'Seam on doubled studs at 48″'],
    ])}</div>
    <div class="col"><div class="callout"><b>Holds and bolts:</b> T-nuts and hold bolts stick out ½–1″ behind the plywood, so <b>none in the red areas</b>. Keep them 1½″+ off studs. Hangboards and pull-up bars go into added 2x6 blocking that spans 2+ studs.</div></div>
  </div>
  ${tb('A-5', 'PLYWOOD LAYOUT')}
</div>

<div class="page">
  <div class="row">
    <div class="col"><h2>S-1 · Cut list</h2>${table(['Part', 'Qty', 'Length', 'Notes'], cut)}</div>
    <div class="col" style="flex:1.25"><h2>Fastener schedule</h2>${table(['Connection', 'Fastener', 'Spacing'], fasteners)}</div>
  </div>
  <div class="callout blue"><b>Tapcon rules:</b> block face only, 1″+ from mortar joints, 4″+ below the top of the block and 4″+ apart. Drill ½″ deeper than the screw goes, vacuum, drive snug, never over-torque. If the block is lightweight (it powders or chips easily), tighten to 6″ o.c. Hex heads back out cleanly later.</div>
  ${tb('S-1', 'CUT LIST · FASTENERS')}
</div>

<div class="page">
  <h2>B-1 · Build sequence</h2>
  <div class="steps">
    ${steps.slice(0, 6).map(([n, t, time, list]) => `<div class="step"><h3><span class="n">${n}</span>${t}<span class="t">${time}</span></h3><ol>${list.map((x) => `<li>${x}</li>`).join('')}</ol></div>`).join('')}
  </div>
  ${tb('B-1', 'BUILD SEQUENCE (1 OF 2)')}
</div>

<div class="page">
  <h2>B-2 · Build sequence (continued)</h2>
  <div class="steps">
    ${steps.slice(6).map(([n, t, time, list]) => `<div class="step"><h3><span class="n">${n}</span>${t}<span class="t">${time}</span></h3><ol>${list.map((x) => `<li>${x}</li>`).join('')}</ol></div>`).join('')}
  </div>
  <div class="callout"><b>Safety:</b> safety glasses and hearing protection for the rotary hammer, a dust mask (silica) when drilling block, gloves for treated lumber. Shut off and confirm any gas or electrical you move, and get a pro for anything beyond re-strapping. A one-time structural engineer review is a sensible step for a wall adults will hang from.</div>
  ${tb('B-2', 'BUILD SEQUENCE (2 OF 2)')}
</div>
</body></html>`;

fs.writeFileSync(path.join(here, 'build-plans.html'), html);
console.log('wrote build-plans.html · back wall plywood screws:', ply.total);
