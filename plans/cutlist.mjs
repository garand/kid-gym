// Generates plans/cut-list.html: a printable, board-by-board cut list with checkboxes,
// built from plans/plan-data.json (exported from the 3D model).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(here, 'plan-data.json'), 'utf8'));
const LY = data.layout;
const H = data.H, L = data.L, T = 1.5, D4 = 3.5;
const band = LY.band, bayX = LY.back.bayX;

const FR = { 0: '', 0.125: '⅛', 0.25: '¼', 0.375: '⅜', 0.5: '½', 0.625: '⅝', 0.75: '¾', 0.875: '⅞' };
const inch = (v) => {
  const q = Math.round(v * 8) / 8, neg = q < 0 ? '−' : '', a = Math.abs(q), w = Math.floor(a), fr = FR[a - w] ?? '';
  return `${neg}${w === 0 && fr ? '' : w}${fr}″`;
};
const ftin = (v) => {
  const q = Math.round(v * 8) / 8, f = Math.floor(q / 12), r = q - f * 12, w = Math.floor(r);
  return f ? `${f}′-${w}${FR[r - w] ?? ''}″` : inch(q);
};

// ---- piece lengths -------------------------------------------------------------
const lowerStud = band[0] - 3 * T; // 62⅝
const upperStud = H - 2 * T - band[1] - T; // 17⅞
const sideStud = H - 4 * T; // 95
const nLower = LY.back.lower.length, nUpper = LY.back.upper.length;
const nBkL = LY.back.backersLower.length, nBkU = LY.back.backersUpper.length;
const x0 = -D4, x1 = L + D4; // back-wall plate run
const seg = (a, b) => b - a;

const box = '<span class="cb"></span>';
const sections = [];

// 2x6 × 8′ (93″ precut) -------------------------------------------------------------
{
  const rows = [];
  for (let i = 1; i <= nLower; i++) {
    const up = i <= nUpper;
    rows.push([`${box} ${i}`, `<b>${inch(lowerStud)}</b> LS-${i}`, up ? `<b>${inch(upperStud)}</b> US-${i}` : `<span class="muted">${inch(upperStud)} spare</span>`, `LS-${i} @ ${inch(LY.back.lower[i - 1])}${up ? ` · US-${i} @ ${inch(LY.back.upper[i - 1])}` : ''}`]);
  }
  const shorts = [
    ['Lower top plate (end)', seg(192, x1), '192″ → right end', 'Upper bottom plate (start)', seg(bayX, 48), `${inch(bayX)} → 48″`],
    ['2nd bottom plate (start)', seg(x0, 48), 'left end → 48″'],
    ['Top plate, lower layer (end)', seg(192, x1), '192″ → right end'],
    ['Top plate, upper layer (start)', seg(x0, 48), 'left end → 48″'],
  ];
  shorts.forEach(([n, len, where, n2, len2, where2], k) => rows.push([`${box} ${nLower + k + 1}`, `<b>${ftin(len)}</b> ${n}`, n2 ? `<b>${ftin(len2)}</b> ${n2}` : '', n2 ? `${where} · ${where2}` : where]));
  rows.push([`${box} ${nLower + shorts.length + 1}–${nLower + shorts.length + 2}`, '<span class="muted">spares</span>', '', 'Bad studs, mis-cuts']);
  sections.push({
    title: '2x6 × 93″ precut studs (Lowe\'s #6056)',
    qty: nLower + shorts.length + 2,
    note: `Boards 1–${nLower}: each one gives a lower stud (LS) and an upper stud (US). Studs are <b>cut to fit each spot</b>: measure plate to plate before cutting. Nominal lengths are shown.`,
    head: ['Board', 'Cut 1', 'Cut 2', 'Goes to (x from inside left corner)'],
    rows,
  });
}
// 2x6 × 10′ -------------------------------------------------------------------------
sections.push({
  title: '2x6 × 10′ kiln-dried',
  qty: 10,
  note: 'The two long pieces of each untreated plate layer (the third piece comes from a 93″ precut). Every splice lands between a doubled stud pair at a sheet seam (48″, 96″, 144″, 192″), and layers that touch are offset 48″ (sheet A-4). No board longer than 10′.',
  head: ['Board', 'Cut', 'Layer', 'Runs'],
  rows: [
    [`${box} 1`, `<b>${ftin(seg(48, 144))}</b>`, '2nd bottom plate', '48″ → 144″'],
    [`${box} 2`, `<b>${ftin(seg(144, x1))}</b>`, '2nd bottom plate', '144″ → right end'],
    [`${box} 3`, `<b>${ftin(seg(x0, 96))}</b>`, 'Lower top plate', 'left end → 96″'],
    [`${box} 4`, `<b>${ftin(seg(96, 192))}</b>`, 'Lower top plate', '96″ → 192″'],
    [`${box} 5`, `<b>${ftin(seg(48, 144))}</b>`, 'Upper bottom plate', '48″ → 144″'],
    [`${box} 6`, `<b>${ftin(seg(144, x1))}</b>`, 'Upper bottom plate', '144″ → right end'],
    [`${box} 7`, `<b>${ftin(seg(x0, 96))}</b>`, 'Top plate, lower layer', 'left end → 96″'],
    [`${box} 8`, `<b>${ftin(seg(96, 192))}</b>`, 'Top plate, lower layer', '96″ → 192″'],
    [`${box} 9`, `<b>${ftin(seg(48, 144))}</b>`, 'Top plate, upper layer (against joists)', '48″ → 144″'],
    [`${box} 10`, `<b>${ftin(seg(144, x1))}</b>`, 'Top plate, upper layer (against joists)', '144″ → right end'],
  ],
});
// treated 2x6 ----------------------------------------------------------------------
sections.push({
  title: 'Treated 2x6, ground contact: 2 × 10′ + 1 × 8′',
  qty: 3,
  note: 'Back-wall bottom plate on sill sealer. Splices at 96″ and 192″ (48″ from the 2nd bottom plate\'s splices).',
  head: ['Board', 'Cut', 'Layer', 'Runs'],
  rows: [
    [`${box} 1 (10′)`, `<b>${ftin(seg(x0, 96))}</b>`, 'Bottom plate', 'left end → 96″'],
    [`${box} 2 (10′)`, `<b>${ftin(seg(96, 192))}</b>`, 'Bottom plate', '96″ → 192″'],
    [`${box} 3 (8′)`, `<b>${ftin(seg(192, x1))}</b>`, 'Bottom plate', '192″ → right end'],
  ],
});
// treated 2x4 × 8′ ------------------------------------------------------------------
{
  const rows = [];
  const pairs = Math.min(nBkU * 2, nBkL * 2);
  let b = 1;
  // lower layer + upper layer from one board
  for (let i = 0; i < pairs; i++, b++) {
    const lowerIdx = Math.floor(i / 2) + 1, layer = (i % 2) + 1;
    rows.push([`${box} ${b}`, `<b>${inch(lowerStud)}</b> BL-${lowerIdx}.${layer}`, `<b>${inch(upperStud)}</b> BU-${lowerIdx}.${layer}`, `BL-${lowerIdx} @ ${inch(LY.back.backersLower[lowerIdx - 1][0])} · BU-${lowerIdx} @ ${inch(LY.back.backersUpper[lowerIdx - 1][0])}`]);
  }
  for (let i = pairs; i < nBkL * 2; i++, b++) {
    const lowerIdx = Math.floor(i / 2) + 1, layer = (i % 2) + 1;
    rows.push([`${box} ${b}`, `<b>${inch(lowerStud)}</b> BL-${lowerIdx}.${layer}`, '', `BL-${lowerIdx} @ ${inch(LY.back.backersLower[lowerIdx - 1][0])}`]);
  }
  rows.push([`${box} ${b}–${b + 1}`, '<span class="muted">spares</span>', '', '']);
  b += 2;
  rows.push([`${box} ${b}`, '<b>96″</b> full board', '', 'Right side wall bottom plate']);
  rows.push([`${box} ${b + 1}`, '<b>48″</b>', '<span class="muted">48″ offcut</span>', 'Left side wall bottom plate']);
  sections.push({
    title: 'Treated 2x4 × 8′, ground contact (#1255869)',
    qty: b + 1,
    note: `Backers: ${nBkL} lower (BL) and ${nBkU} upper (BU), 2 layers each (.1 against the block, .2 on top). <b>No upper backers in the drain bay.</b> Lower layer pieces sit between the 2nd bottom plate and the lower top plate, and upper pieces between the upper bottom plate and the top plate. Measure each.`,
    head: ['Board', 'Cut 1', 'Cut 2', 'Goes to (backer left edge, x)'],
    rows,
    placement: `<b>Backer left edges</b> (x): lower ${LY.back.backersLower.map(([a], i) => `BL-${i + 1} ${inch(a)}`).join(' · ')}. Upper ${LY.back.backersUpper.map(([a], i) => `BU-${i + 1} ${inch(a)}`).join(' · ')}.`,
  });
}
// 2x4 × 104⅝″ ------------------------------------------------------------------------
{
  const left = LY.sides.find((s) => s.key === 'left'), right = LY.sides.find((s) => s.key === 'right');
  const rows = [];
  let b = 1;
  for (const s of [left, right]) for (const z of s.studs) rows.push([`${box} ${b++}`, `<b>${inch(sideStud)}</b>`, s.key === 'left' ? 'Left wall' : 'Right wall', `@ ${inch(z)} from the back wall`]);
  rows.push([`${box} ${b}`, '<span class="muted">spare</span>', '', '']);
  sections.push({
    title: '2x4 × 104⅝″ precut studs (#45579)',
    qty: b,
    note: 'Side wall studs between a double bottom plate and a double top plate. Measure each spot: slab to joist varies.',
    head: ['Board', 'Cut', 'Wall', 'Position'],
    rows,
  });
}
// 2x4 × 96″ ---------------------------------------------------------------------------
sections.push({
  title: '2x4 × 96″ kiln-dried (#6005)',
  qty: 6,
  note: 'Side wall plates and ladder blocking. Ladder blocks fit between the two joists over each wall (≈14½″, measure).',
  head: ['Board', 'Cuts', '', 'Goes to'],
  rows: [
    [`${box} 1`, '<b>96″</b>', '', 'Right wall: 2nd bottom plate'],
    [`${box} 2`, '<b>96″</b>', '', 'Right wall: top plate, lower layer'],
    [`${box} 3`, '<b>96″</b>', '', 'Right wall: top plate, upper layer'],
    [`${box} 4`, '<b>48″</b> + <b>48″</b>', '', 'Left wall: 2nd bottom plate + top plate, lower layer'],
    [`${box} 5`, '<b>48″</b> + 3 × <b>≈14½″</b>', '', 'Left wall: top plate, upper layer + 3 ladder blocks'],
    [`${box} 6`, '3 × <b>≈14½″</b>', '', '3 ladder blocks (2 over left wall, 4 over right total)'],
  ],
});
// plywood -----------------------------------------------------------------------------
sections.push({
  title: '¾″ UV prefinished birch, 4 × 8 (Menards #1251700)',
  qty: 8,
  note: 'Full 96″ height, no height cuts. Rip with a 60–80 tooth blade and the good face as needed. Ease and seal every cut edge. Mark the no-screw band (67⅛″–78⅝″ from the floor, which is 64⅝″–76⅛″ up from the sheet\'s bottom edge) on the back of each back-wall sheet.',
  head: ['Sheet', 'Size', 'Wall', 'Notes'],
  rows: [
    [`${box} 1`, '<b>48″ × 96″</b>', 'Back (left-most)', 'Cleanout access sheet. Drain bay at its upper left'],
    [`${box} 2`, '<b>48″ × 96″</b>', 'Back', ''],
    [`${box} 3`, '<b>48″ × 96″</b>', 'Back', ''],
    [`${box} 4`, '<b>48″ × 96″</b>', 'Back', ''],
    [`${box} 5`, '<b>≈47½″ × 96″</b>', 'Back (right-most)', 'Measure after sheets 1–4 are up, then rip'],
    [`${box} L1`, '<b>47¼″ × 96″</b>', 'Left wall', 'Rip ¾″ off. Butts the back-wall sheet'],
    [`${box} R1`, '<b>47¼″ × 96″</b>', 'Right wall', 'Rip ¾″ off. Butts the back-wall sheet'],
    [`${box} R2`, '<b>48″ × 96″</b>', 'Right wall', 'Full sheet, seam on doubled studs at 48″'],
  ],
});

// summary of stock
const stock = sections.map((s) => [s.title, s.qty]);

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Kid Gym Walls: Cut List</title>
<style>
@page { size: Letter; margin: 0.45in 0.5in; }
* { box-sizing: border-box; }
body { font-family: -apple-system, 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #1d2330; font-size: 9pt; line-height: 1.3; margin: 0; }
h1 { font-size: 18pt; margin: 0 0 2px; }
.sub { color: #5d6573; font-size: 8.6pt; margin-bottom: 10px; }
h2 { font-size: 11.5pt; margin: 14px 0 2px; display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #1d2330; padding-bottom: 2px; break-after: avoid; }
h2 .q { font-size: 9pt; color: #5d6573; font-weight: 600; }
.note { color: #4b5361; font-size: 8.3pt; margin: 3px 0 4px; break-after: avoid; }
table { border-collapse: collapse; width: 100%; font-size: 8.6pt; }
th { text-align: left; font-size: 7pt; text-transform: uppercase; letter-spacing: 0.04em; color: #5d6573; border-bottom: 1px solid #1d2330; padding: 3px 4px; }
td { border-bottom: 1px solid #e3e6eb; padding: 3.5px 4px; vertical-align: top; font-variant-numeric: tabular-nums; }
tr { break-inside: avoid; }
td:first-child { white-space: nowrap; width: 62px; font-weight: 700; }
.cb { display: inline-block; width: 10px; height: 10px; border: 1.3px solid #1d2330; border-radius: 2px; vertical-align: -1px; margin-right: 4px; }
.muted { color: #8a919c; }
.place { font-size: 7.6pt; color: #4b5361; margin-top: 4px; line-height: 1.45; }
.summary { width: 100%; margin-bottom: 4px; }
.summary td:first-child { width: auto; font-weight: 500; }
.rules { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 18px; font-size: 8.3pt; background: #f6f7f9; border: 1px solid #e3e6eb; border-radius: 6px; padding: 7px 10px; }
.warn { background: #fdeeee; border: 1px solid #f2b8b8; border-radius: 6px; padding: 6px 9px; font-size: 8.4pt; margin-top: 8px; }
.foot { color: #8a919c; font-size: 7.5pt; margin-top: 10px; }
</style></head><body>
<h1>Kid Gym Walls: Cut List</h1>
<div class="sub">Board-by-board · check off each cut · rev 6 · x = distance from the inside face of the left side wall · heights from the slab · pairs with <i>Kid-Gym-Build-Plans.pdf</i></div>

<table class="summary"><tr><th>Stock</th><th>Boards</th></tr>${stock.map(([t, q]) => `<tr><td>${t}</td><td>${q}</td></tr>`).join('')}</table>

<div class="rules">
  <div><b>Key heights (from slab):</b> 3″ top of the double bottom plate · 65⅝″ under the lower top plate · <b>67⅛″–78⅝″ no-screw band</b> · 80⅛″ top of the upper bottom plate · 98″ under the top plates · 101″ joists.</div>
  <div><b>Key depths (from block face):</b> ¾″ back of the 2x6s · 3″ front of the backers · 6″ front of the sewer pipe · 6¼″ back of the plywood (where the mats stop) · 7″ plywood face.</div>
  <div><b>Measure before every cut.</b> Lengths are nominal from the model. Slabs and joists aren't flat, so cut studs and blocks to fit their spot.</div>
  <div><b>Label every piece</b> (LS-3, BU-7.2…) with a carpenter's pencil as you cut, so it goes to the x position listed.</div>
</div>

${sections.map((s) => `
<h2>${s.title}<span class="q">${s.qty} boards</span></h2>
<div class="note">${s.note}</div>
<table><tr>${s.head.map((h) => `<th>${h}</th>`).join('')}</tr>${s.rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>
${s.placement ? `<div class="place">${s.placement}</div>` : ''}`).join('')}

<div class="warn"><b>Never screw, drill or bolt</b> into the plywood between <b>67⅛″ and 78⅝″</b> off the floor, or in the drain bay (left 15⅞″ of the back wall above the band). The sewer and sink drain are ¼″ behind the plywood.</div>
<div class="foot">Generated from the kid-gym 3D planner: ${nLower} lower + ${nUpper} upper back studs, ${nBkL} + ${nBkU} backers, ${LY.sides.reduce((n, s) => n + s.studs.length, 0)} side studs, 8 sheets.</div>
</body></html>`;

fs.writeFileSync(path.join(here, 'cut-list.html'), html);
console.log('wrote cut-list.html');
