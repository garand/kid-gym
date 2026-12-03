// App state: the room settings + the list of placed equipment. Persisted to localStorage.
import { CATALOG } from './catalog.js';
import { myGearLayout, layoutItems } from './gear.js';

const KEY = 'kid-gym:layout:v5';
const OLD_KEYS = ['kid-gym:layout:v4', 'kid-gym:layout:v3'];

export const JOISTS = {
  '2x8': { label: '2x8 (7¼")', depthIn: 7.25, widthIn: 1.5 },
  '2x10': { label: '2x10 (9¼")', depthIn: 9.25, widthIn: 1.5 },
  '2x12': { label: '2x12 (11¼")', depthIn: 11.25, widthIn: 1.5 },
  tji: { label: 'I-joist (11⅞")', depthIn: 11.875, widthIn: 2.5, iJoist: true },
};

export const DEFAULT_ROOM = {
  length: 20, // along the back wall, between the side walls (ft)
  width: 12, // out from the face of the back stud wall (ft)
  ceilingHeight: 101 / 12, // concrete floor to bottom of joists: measured ~101"
  joist: '2x10',
  joistSpacingIn: 16,
  joistOffsetIn: 0.75, // center of first joist from the left end (in)
  pipeDepthIn: 6, // sewer line: how far its front sticks out from the block (in)
  pipeClearIn: 0.25, // air gap between the pipe and the back of the plywood (in)
  sinkDrain: true, // 2" sink drain that drops in from the joists at the left end (from the photos)
  sinkDropXIn: -8.5, // vertical drop center, from the gym's left end (negative = past the end)
  sinkTeeXIn: 7, // cleanout tee on the main, from the gym's left end
  sinkJogBelowJoistsIn: 12.9, // sideways jog center, below the bottom of the joists
  sinkOdIn: 2.375,
  pipeOdIn: 3.25, // sewer pipe OD: printed "3.25\" OD" (3" PVC sewer & drain)
  pipeMarginAboveIn: 1.5, // open space kept above the pipe inside the band (in)
  pipeMarginBelowIn: 5, // below the pipe: the standoff brackets hang ~4" under it, plus 1" (in)
  plywoodAboveMats: true, // sheets start just above the mats so the mats slide under them
  leftWallFt: 4,
  rightWallFt: 8,
  studSpacingIn: 16,
  plywood: true, // 4x8 sheets, run vertically, screwed (not glued) so each one can come off
  plywoodIn: 0.75,
  wallToJoists: true, // walls run full height; top plates screw straight to the joists (mechanicals get moved)
  topFiller: false, // plywood strip above the 8' sheets
  columnFromBlockIn: 152.5, // steel stanchions: center distance from the block face
  columnDiaIn: 3,
  columnCount: 2, // evenly spaced along the gym (1/3 and 2/3)
  removedSheets: [], // sheet ids currently pulled off for access
  sewerLeftIn: 73.75, // floor to pipe center at the left end of the gym (measured)
  sewerRightIn: 75.5, // floor to pipe center at the right end (measured)
  matThicknessIn: 2,
  matLengthFt: 10, // each folding mat is 4' x 10'
  matWidthFt: 4,
  matPanelFt: 2.5, // fold panels: four 2.5' panels per mat
  matOrient: 'along', // mat's 10' side runs along the back wall
  matScheme: 'byrg',
  wallFinish: 'raw',
  showDims: true,
  showZones: true,
  showGrid: false,
};

let n = 0;
export const newId = () => `i${Date.now().toString(36)}${(n++).toString(36)}`;

/** The room starts with the gear that was actually bought. */
export function starterItems() {
  return myGearLayout(newId);
}

function fresh() {
  return { room: { ...DEFAULT_ROOM }, items: starterItems(), layout: 'loop' };
}

function normalize(s) {
  const room = { ...DEFAULT_ROOM, ...(s?.room || {}) };
  if (room.ceilingHeight === 7.5) room.ceilingHeight = DEFAULT_ROOM.ceilingHeight; // old placeholder default
  if (!JOISTS[room.joist]) room.joist = DEFAULT_ROOM.joist;
  const items = (Array.isArray(s?.items) ? s.items : [])
    .filter((it) => it && CATALOG[it.type])
    .map((it) => ({
      id: typeof it.id === 'string' ? it.id : newId(),
      type: it.type,
      x: Number(it.x) || 0,
      z: Number(it.z) || 0,
      rot: Number(it.rot) || 0,
      params: { ...(it.params || {}) },
      hidden: !!it.hidden,
    }));
  return { room, items, layout: typeof s?.layout === 'string' ? s.layout : null };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
    // Older save: keep its room and layout, and add any purchased gear it doesn't have yet.
    for (const k of OLD_KEYS) {
      const old = localStorage.getItem(k);
      if (!old) continue;
      const s = JSON.parse(old);
      const items = Array.isArray(s?.items) ? s.items : [];
      const has = new Set(items.map((it) => it?.type));
      return normalize({ room: s?.room, items: [...items, ...starterItems().filter((it) => !has.has(it.type))] });
    }
  } catch {
    /* storage blocked or bad JSON — start fresh */
  }
  return null;
}

class Store extends EventTarget {
  constructor() {
    super();
    this.state = load() ?? fresh();
    this.selected = null;
  }
  on(type, fn) {
    this.addEventListener(type, (e) => fn(e.detail));
  }
  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.state));
      } catch {
        /* ignore */
      }
    }, 250);
  }
  item(id) {
    return this.state.items.find((i) => i.id === id);
  }
  setRoom(patch) {
    Object.assign(this.state.room, patch);
    this.emit('room');
    this.save();
  }
  addItem(item) {
    this.state.items.push(item);
    this.emit('items');
    this.select(item.id);
    this.save();
  }
  updateParams(id, patch) {
    const it = this.item(id);
    if (!it) return;
    Object.assign(it.params, patch);
    this.emit('items');
    this.save();
  }
  /** Hide or show items in the 3D view (they stay in the layout). Hidden items are left out of the clearance checks. */
  setHidden(ids, hidden) {
    let changed = false;
    for (const id of ids) {
      const it = this.item(id);
      if (it && it.hidden !== hidden) {
        it.hidden = hidden;
        changed = true;
      }
    }
    if (!changed) return;
    if (hidden && ids.includes(this.selected)) this.select(null);
    this.emit('visibility');
    this.save();
  }
  removeItem(id) {
    this.state.items = this.state.items.filter((i) => i.id !== id);
    if (this.selected === id) this.select(null);
    this.emit('items');
    this.save();
  }
  /** Position/rotation changed (cheap — no geometry rebuild). */
  moved(id) {
    this.emit('move', id);
    this.save();
  }
  select(id) {
    this.selected = id;
    this.emit('select', id);
  }
  /** Switch to one of the themed layouts (room settings stay). */
  useLayout(id) {
    this.state.items = normalize({ items: layoutItems(id, newId) }).items;
    this.state.layout = id;
    this.select(null);
    this.emit('items');
    this.emit('layout');
    this.save();
  }
  replace(state) {
    this.state = state ? normalize(state) : fresh();
    this.selected = null;
    this.emit('room');
    this.emit('items');
    this.emit('select', null);
    this.emit('layout');
    this.save();
  }
}

export const store = new Store();
