// Side panel: catalog, selected-item inspector, item list, room settings.
import { CATALOG, GROUPS, resolveParams } from './catalog.js';
import { LAYOUTS } from './gear.js';
import { store, JOISTS } from './store.js';
import { MAT_SCHEMES, WALL_FINISHES } from './room.js';
import { fmtFtIn } from './units.js';

const $ = (sel) => document.querySelector(sel);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid);
  return el;
};

const svg = (d) => () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = d;
  return s;
};
const EYE = svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>');
const EYE_OFF = svg('<path d="M10.7 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.2 3.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m2 2 20 20"/>');

export function initUI({ editor, getCtx }) {
  // ---- catalog -------------------------------------------------------------
  const cat = $('#catalog');
  for (const g of GROUPS) {
    const entries = Object.entries(CATALOG).filter(([, e]) => e.group === g.id);
    cat.append(
      h('div', { class: 'cat-group' }, h('h3', {}, g.label)),
      h(
        'div',
        { class: 'cat-grid' },
        entries.map(([type, e]) =>
          h('button', { class: 'cat-btn', title: `Add ${e.name}`, onclick: () => editor.add(type) }, h('span', { class: 'ico' }, e.icon), h('span', {}, e.name)),
        ),
      ),
    );
  }

  // ---- themed layouts --------------------------------------------------------
  const layoutsBox = $('#layouts');
  function renderLayouts() {
    layoutsBox.replaceChildren(
      ...Object.entries(LAYOUTS).map(([id, l]) =>
        h(
          'button',
          {
            class: `layout-btn ${store.state.layout === id ? 'on' : ''}`,
            type: 'button',
            'aria-pressed': String(store.state.layout === id),
            onclick: () => {
              if (store.state.layout === id) return;
              if (confirm(`Switch to “${l.name}”? Your room settings stay; the gear moves to this layout. Export first if you want to keep the current one.`)) store.useLayout(id);
            },
          },
          h('span', { class: 'layout-name' }, l.name),
          h('span', { class: 'layout-route' }, l.route),
        ),
      ),
    );
  }
  renderLayouts();
  store.on('layout', renderLayouts);

  // ---- selected inspector --------------------------------------------------
  const selSection = $('#selSection');
  const selBody = $('#selBody');
  let posInputs = null;
  let warnBox = null;
  $('#selClose').onclick = () => store.select(null);

  function renderSelected() {
    const it = store.selected && store.item(store.selected);
    selSection.hidden = !it;
    selBody.replaceChildren();
    posInputs = warnBox = null;
    if (!it) return;
    const e = CATALOG[it.type];
    const ctx = getCtx();
    $('#selTitle').textContent = `${e.icon} ${e.name}`;

    const mountLabel = { floor: 'On the mats', ceiling: e.snapJoist ? 'Hangs from a joist' : 'Hangs from the joists', wall: 'On the back wall' }[e.mount];
    selBody.append(h('div', { class: 'chip' }, mountLabel));
    if (e.note) selBody.append(h('p', { class: 'hint note' }, typeof e.note === 'function' ? e.note(resolveParams(it.type, it.params, ctx)) : e.note));

    // Position
    const xIn = h('input', { type: 'number', step: '0.5' });
    const zIn = h('input', { type: 'number', step: '0.5', disabled: e.mount === 'wall' });
    const xHint = h('span', { class: 'hint' });
    const zHint = h('span', { class: 'hint' });
    const commit = () => editor.setPosition(it.id, Number(xIn.value) / 12, Number(zIn.value) / 12);
    xIn.onchange = zIn.onchange = commit;
    posInputs = { xIn, zIn, xHint, zHint };
    selBody.append(
      h('div', { class: 'field-row' },
        h('label', { class: 'field' }, h('span', {}, 'From left end (in)'), xIn, xHint),
        h('label', { class: 'field' }, h('span', {}, e.mount === 'wall' ? 'On the wall' : 'From back wall (in)'), zIn, zHint),
      ),
    );
    updatePosition();

    if (e.mount !== 'wall') {
      const rotLabel = h('span', { class: 'rot-val' });
      posInputs.rotLabel = rotLabel;
      selBody.append(
        h('div', { class: 'rot-row' },
          h('span', { class: 'lbl' }, 'Rotate'),
          h('button', { onclick: () => editor.rotate(it.id, -15) }, '↺ 15°'),
          h('button', { onclick: () => editor.rotate(it.id, 15) }, '↻ 15°'),
          h('button', { onclick: () => editor.rotate(it.id, 90) }, '90°'),
          rotLabel,
        ),
      );
      updatePosition();
    }

    // Params
    const defs = e.params ? e.params(ctx) : {};
    const p = resolveParams(it.type, it.params, ctx);
    for (const [k, d] of Object.entries(defs)) {
      if (d.type === 'range') {
        const val = h('span', { class: 'val' }, fmtVal(k, p[k], d));
        const input = h('input', { type: 'range', min: d.min, max: d.max, step: d.step, value: p[k] });
        input.oninput = () => {
          val.textContent = fmtVal(k, Number(input.value), d);
          store.updateParams(it.id, { [k]: Number(input.value) });
        };
        selBody.append(h('label', { class: 'field' }, h('span', { class: 'lbl-row' }, d.label, val), input));
      } else if (d.type === 'color') {
        const input = h('input', { type: 'color', value: p[k] });
        input.oninput = () => store.updateParams(it.id, { [k]: input.value });
        selBody.append(h('label', { class: 'field inline' }, h('span', {}, d.label), input));
      } else if (d.type === 'select') {
        const input = h('select', {}, d.options.map((o) => h('option', { value: o, selected: o === p[k] }, o)));
        input.onchange = () => store.updateParams(it.id, { [k]: input.value });
        selBody.append(h('label', { class: 'field inline' }, h('span', {}, d.label), input));
      }
    }

    warnBox = h('div', { class: 'warns' });
    selBody.append(warnBox);
    renderWarnings();

    selBody.append(
      h('div', { class: 'btn-row' },
        h('button', { onclick: () => editor.duplicate(it.id) }, 'Duplicate'),
        h('button', { class: 'danger', onclick: () => store.removeItem(it.id) }, 'Delete'),
      ),
    );
  }

  function fmtVal(k, v, d) {
    if (d?.fmt) return d.fmt(v);
    if (k === 'density') return `${v.toFixed(1)}`;
    if (k === 'seed') return `#${v}`;
    return fmtFtIn(v);
  }

  function updatePosition() {
    const it = store.selected && store.item(store.selected);
    if (!it || !posInputs) return;
    const { xIn, zIn, xHint, zHint, rotLabel } = posInputs;
    if (document.activeElement !== xIn) xIn.value = +(it.x * 12).toFixed(2);
    if (document.activeElement !== zIn) zIn.value = +(it.z * 12).toFixed(2);
    xHint.textContent = fmtFtIn(it.x);
    zHint.textContent = CATALOG[it.type].mount === 'wall' ? '' : fmtFtIn(it.z);
    if (rotLabel) rotLabel.textContent = `${Math.round(it.rot)}°`;
  }

  function renderWarnings() {
    if (!warnBox) return;
    const list = editor.conflicts.get(store.selected) || [];
    warnBox.replaceChildren(...[...new Set(list)].map((m) => h('div', { class: 'warn' }, '⚠ ', m)));
  }

  // ---- item list -------------------------------------------------------------
  const list = $('#itemList');
  const toggleAll = $('#btnToggleAll');
  toggleAll.onclick = () => {
    const items = store.state.items;
    const anyShown = items.some((it) => !it.hidden);
    store.setHidden(items.map((it) => it.id), anyShown);
  };
  function renderList() {
    const items = store.state.items;
    const shown = items.filter((it) => !it.hidden).length;
    $('#itemCount').textContent = !items.length ? '' : shown === items.length ? `${items.length}` : `${shown} of ${items.length} shown`;
    toggleAll.hidden = !items.length;
    toggleAll.textContent = shown ? 'Hide all' : 'Show all';
    list.replaceChildren(
      ...items.map((it) => {
        const e = CATALOG[it.type];
        const bad = !it.hidden && editor.conflicts.has(it.id);
        const eye = h(
          'button',
          {
            class: 'eye',
            title: it.hidden ? `Show ${e.name}` : `Hide ${e.name}`,
            'aria-label': it.hidden ? `Show ${e.name}` : `Hide ${e.name}`,
            'aria-pressed': String(!it.hidden),
            onclick: (ev) => {
              ev.stopPropagation();
              store.setHidden([it.id], !it.hidden);
            },
          },
          it.hidden ? EYE_OFF() : EYE(),
        );
        return h(
          'li',
          {
            class: `${it.id === store.selected ? 'sel' : ''} ${bad ? 'bad' : ''} ${it.hidden ? 'off' : ''}`,
            onclick: () => {
              if (it.hidden) store.setHidden([it.id], false);
              store.select(it.id);
            },
          },
          h('span', { class: 'ico' }, e.icon),
          h('span', { class: 'nm' }, e.name),
          bad ? h('span', { class: 'badge', title: editor.conflicts.get(it.id).join('\n') }, '⚠') : null,
          eye,
        );
      }),
    );
    if (!items.length) list.append(h('li', { class: 'empty' }, 'Empty room — add something above.'));
  }

  // ---- room settings ---------------------------------------------------------
  function renderRoom() {
    const r = store.state.room;
    const body = $('#roomBody');
    body.replaceChildren();
    const set = (k, v) => store.setRoom({ [k]: v });

    const num = (label, k, step, min, max) => {
      const input = h('input', { type: 'number', step, min, max, value: r[k] });
      input.onchange = () => {
        const v = Math.min(max, Math.max(min, Number(input.value) || r[k]));
        input.value = v;
        set(k, v);
      };
      return h('label', { class: 'field' }, h('span', {}, label), input);
    };
    const sel = (label, k, options) => {
      const input = h('select', {}, Object.entries(options).map(([v, t]) => h('option', { value: v, selected: String(r[k]) === v }, t)));
      input.onchange = () => set(k, isNaN(Number(input.value)) ? input.value : Number(input.value));
      return h('label', { class: 'field inline' }, h('span', {}, label), input);
    };
    const check = (label, k) => {
      const input = h('input', { type: 'checkbox', checked: !!r[k] });
      input.onchange = () => set(k, input.checked);
      return h('label', { class: 'check' }, input, h('span', {}, label));
    };

    function toggleRow(label, k) {
      const input = h('input', { type: 'checkbox', checked: !!r[k] });
      input.onchange = () => set(k, input.checked);
      return h('label', { class: 'check' }, input, h('span', {}, label));
    }
    function clearanceBlock() {
      const c = getCtx();
      const box = h('div', { class: 'ply' });
      box.append(
        toggleRow('Frame walls all the way to the joists', 'wallToJoists'),
        h('p', { class: 'note' }, r.wallToJoists
          ? 'Top plate screws straight into the joists, but it has to get past anything hung under them.'
          : `Precut-stud wall, ${fmtFtIn(c.sheets?.wallH ?? 0)} tall, leaving ${fmtFtIn(c.H - (c.sheets?.wallH ?? 0))} open above for pipes, wires and ducts. 2x4 spacer blocks tie it to the joists at spots that are clear.`),
        h('div', { class: 'field-row' }, num('Stanchion center from block (in)', 'columnFromBlockIn', 0.5, 60, 300), num('Stanchion dia (in)', 'columnDiaIn', 0.25, 1, 12)),
      );
      if (c.mats.clearance != null) {
        const cl = c.mats.clearance * 12;
        box.append(h('div', { class: cl >= 0 ? 'ok' : 'warn' }, cl >= 0
          ? `✓ Mats clear the stanchions by ${cl.toFixed(1)}"`
          : `⚠ Mats run ${(-cl).toFixed(1)}" into the stanchions. The block-to-finished-wall stack is ${c.stackIn.toFixed(2)}"; it needs to be ${(c.stackIn + cl).toFixed(2)}" or less.`));
      }
      return box;
    }
    function plywoodBlock() {
      const box = h('div', { class: 'ply' });
      const toggle = h('input', { type: 'checkbox', checked: !!r.plywood });
      toggle.onchange = () => set('plywood', toggle.checked);
      box.append(h('label', { class: 'check strong' }, toggle, h('span', {}, 'Plywood: 4×8 sheets, vertical')));
      if (!r.plywood) return box;
      const s = getCtx().sheets;
      const removed = (r.removedSheets || []).length;
      box.append(
        sel('Thickness', 'plywoodIn', { 0.5: '½"', 0.625: '⅝"', 0.75: '¾"' }),
        h('div', { class: s.ok ? 'ok' : 'warn' },
          s.ok ? '✓ ' : '⚠ ',
          `${s.sheets} sheets · all ${s.seams} seams on doubled studs · every corner and end edge backed`,
          s.filler ? ' · top filler strip on blocking' : ''),
        toggleRow('Plywood starts above the mats (mats slide under)', 'plywoodAboveMats'),
        toggleRow('Plywood strip above the 8′ sheets', 'topFiller'),
        h('p', { class: 'note' }, 'Screwed only, no glue: 6" on edges, 12" in the field. Click any sheet in the 3D view to pull it off for plumbing access, and click it again to put it back.'),
      );
      if (removed) {
        box.append(h('button', { class: 'full', onclick: () => set('removedSheets', []) }, `Put all sheets back (${removed} off)`));
      }
      return box;
    }

    const hVal = h('span', { class: 'val' }, fmtFtIn(r.ceilingHeight));
    const hIn = h('input', { type: 'range', min: 6, max: 9.5, step: 1 / 12, value: r.ceilingHeight });
    hIn.oninput = () => (hVal.textContent = fmtFtIn(Number(hIn.value)));
    hIn.onchange = () => set('ceilingHeight', Number(hIn.value));

    body.append(
      h('div', { class: 'field-row' }, num('Length (ft)', 'length', 0.25, 8, 40), num('Width from back wall (ft)', 'width', 0.25, 6, 30)),
      h('label', { class: 'field' }, h('span', { class: 'lbl-row' }, 'Floor to bottom of joists', hVal), hIn),
      h('p', { class: 'note' }, 'Measure this one — it drives every hang height and clearance check.'),
      sel('Joists', 'joist', Object.fromEntries(Object.entries(JOISTS).map(([k, j]) => [k, j.label]))),
      sel('Joist spacing', 'joistSpacingIn', { 12: '12" o.c.', 16: '16" o.c.', 19.2: '19.2" o.c.', 24: '24" o.c.' }),
      num('First joist center from left end (in)', 'joistOffsetIn', 0.25, 0, 24),
      h('h3', { class: 'sub' }, 'Walls'),
      h('div', { class: 'field-row' }, num('Sewer center, left end (in)', 'sewerLeftIn', 0.25, 12, 110), num('Sewer center, right end (in)', 'sewerRightIn', 0.25, 12, 110)),
      h('div', { class: 'field-row' }, num('Pipe sticks out from block (in)', 'pipeDepthIn', 0.25, 0, 12), num('Air gap behind plywood (in)', 'pipeClearIn', 0.125, 0, 3)),
      h('div', { class: 'field-row' }, num('Pipe OD (in)', 'pipeOdIn', 0.125, 1, 8), num('Open above pipe (in)', 'pipeMarginAboveIn', 0.25, 0, 6)),
      num('Open below pipe, incl. brackets (in)', 'pipeMarginBelowIn', 0.25, 0, 10),
      h('p', { class: 'note' }, `Back wall is two 2x6 walls with a no-screw band from ${fmtFtIn(getCtx().band.y0)} to ${fmtFtIn(getCtx().band.y1)}. Only the plywood crosses it.`),
      h('div', { class: 'field-row' }, num('Left wall (ft)', 'leftWallFt', 0.25, 0, 30), num('Right wall (ft)', 'rightWallFt', 0.25, 0, 30)),
      sel('Stud spacing', 'studSpacingIn', { 16: '16" o.c.', 24: '24" o.c.' }),
      plywoodBlock(),
      clearanceBlock(),
      sel('Block wall', 'wallFinish', Object.fromEntries(Object.entries(WALL_FINISHES).map(([k, s]) => [k, s.label]))),
      h('h3', { class: 'sub' }, 'Mats'),
      h('div', { class: 'field-row' }, num('Mat width (ft)', 'matWidthFt', 0.5, 1, 12), num('Mat length (ft)', 'matLengthFt', 0.5, 1, 20)),
      num('Fold panel width (ft)', 'matPanelFt', 0.25, 0.5, 10),
      sel('Long side runs', 'matOrient', { along: 'Along the back wall', across: 'Out from the back wall' }),
      sel('Thickness', 'matThicknessIn', { 1.25: '1¼"', 1.5: '1½"', 2: '2"', 4: '4"' }),
      sel('Colors', 'matScheme', Object.fromEntries(Object.entries(MAT_SCHEMES).map(([k, s]) => [k, s.label]))),
      h('div', { class: 'checks' }, check('Dimensions', 'showDims'), check('Swing zones', 'showZones'), check('1′ grid', 'showGrid')),
    );
  }

  function renderSummary() {
    const r = store.state.room;
    $('#roomSummary').textContent = `${fmtFtIn(r.width).replace(' 0"', '')} × ${fmtFtIn(r.length).replace(' 0"', '')} · stud walls, block behind`;
  }

  // ---- layout I/O --------------------------------------------------------------
  $('#btnExport').onclick = () => {
    const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'kid-gym-layout.json' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const file = $('#importFile');
  $('#btnImport').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      store.replace(JSON.parse(await f.text()));
    } catch (err) {
      alert(`Couldn't read that file: ${err.message}`);
    }
    file.value = '';
  };
  $('#btnReset').onclick = () => {
    if (confirm('Reset the room and equipment to the starter layout?')) {
      store.replace(null);
      renderLayouts();
    }
  };

  // ---- wiring ----------------------------------------------------------------
  store.on('select', () => {
    renderSelected();
    renderList();
  });
  store.on('items', () => {
    renderList();
    // A param change from this panel shouldn't rebuild it (would steal focus), but add/remove should.
    const it = store.selected && store.item(store.selected);
    if (!it) renderSelected();
  });
  store.on('move', (id) => id === store.selected && updatePosition());
  store.on('visibility', () => renderList());
  store.on('conflicts', () => {
    renderList();
    renderWarnings();
  });
  store.on('sheets', () => renderRoom());
  store.on('room', () => {
    renderSummary();
    renderRoom();
    renderSelected();
  });

  renderSummary();
  renderRoom();
  renderList();
  renderSelected();
}
