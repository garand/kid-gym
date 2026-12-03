import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildRoom, disposeObject, setTreeVisible } from './room.js';
import { store } from './store.js';
import { Editor } from './editor.js';
import { initUI } from './ui.js';
import { CATALOG } from './catalog.js';
import { fmtFtIn } from './units.js';

const stage = document.getElementById('stage');

// ---- renderer / scene --------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.id = 'gl';
stage.prepend(renderer.domElement);

const labels = new CSS2DRenderer();
labels.domElement.className = 'labels';
stage.append(labels.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e8ebef');
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.5;
controls.maxDistance = 90;
controls.maxPolarAngle = Math.PI * 0.92;

scene.add(new THREE.HemisphereLight('#ffffff', '#8d929b', 0.75));
const sun = new THREE.DirectionalLight('#fff5e8', 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
scene.add(sun, sun.target);

// ---- room + editor -------------------------------------------------------------
let room = null;
const readout = document.getElementById('readout');
const editor = new Editor({
  scene,
  camera,
  controls,
  dom: renderer.domElement,
  onHover(info) {
    if (!info) return (readout.textContent = '');
    if (info.text) return (readout.textContent = info.text);
    const parts = [];
    if (info.x != null) parts.push(`${fmtFtIn(info.x)} from left end`, `${fmtFtIn(info.z)} from back wall`);
    if (info.item) parts.unshift(CATALOG[info.item.type].name);
    readout.textContent = parts.join('  ·  ');
  },
  // Click a plywood sheet to pull it off (plumbing access); click its outline to put it back.
  hoverBackground(ray) {
    const s = room?.sheetAt(ray);
    if (!s) return null;
    const off = (store.state.room.removedSheets || []).includes(s.id);
    return `${s.label} · ${s.size} · ${off ? 'off: click to put back' : `${s.screwCount} screws: click to remove`}`;
  },
  onBackgroundClick(ray) {
    const s = room?.sheetAt(ray);
    if (!s) return false;
    toggleSheet(s.id);
    return true;
  },
});

function toggleSheet(id) {
  const r = store.state.room;
  const set = new Set(r.removedSheets || []);
  set.has(id) ? set.delete(id) : set.add(id);
  r.removedSheets = [...set];
  room.applyRemoved(r.removedSheets);
  store.save();
  store.emit('sheets');
}

function rebuildRoom() {
  if (room) {
    scene.remove(room.group);
    disposeObject(room.group);
  }
  room = buildRoom(store.state.room);
  scene.add(room.group);
  const { L, W } = room.ctx;
  sun.position.set(L / 2 + 6, 28, W / 2 + 10);
  sun.target.position.set(L / 2, 0, W / 2);
  editor.setRoom(room.ctx);
}

// Must subscribe before the UI so the room context is fresh when panels render.
store.on('room', () => {
  rebuildRoom();
  editor.sync();
});
rebuildRoom();

initUI({ editor, getCtx: () => room.ctx });

// ---- views ---------------------------------------------------------------------
const VIEWS = {
  overview: ({ L, W }) => ({ pos: [L + 7, 11, W + 13], target: [L / 2, 2.5, W / 2] }),
  top: ({ L, W }) => ({ pos: [L / 2, 30, W / 2 + 0.01], target: [L / 2, 0, W / 2] }),
  wall: ({ L, W, H }) => ({ pos: [L / 2, H * 0.55, W + 14], target: [L / 2, H * 0.45, 0] }),
  doorway: ({ L, W }) => ({ pos: [0.9, 5.3, W - 0.9], target: [L * 0.65, 2.6, W * 0.3] }),
  kid: ({ L, W }) => ({ pos: [L - 0.8, 3.1, W * 0.45], target: [L * 0.2, 3.2, W * 0.4] }),
};
let tween = null;
function flyTo(pos, target, ms = 750) {
  tween = {
    t0: performance.now(),
    ms,
    fromP: camera.position.clone(),
    fromT: controls.target.clone(),
    toP: new THREE.Vector3(...pos),
    toT: new THREE.Vector3(...target),
  };
}
function setView(name, instant = false) {
  const v = VIEWS[name](room.ctx);
  document.querySelectorAll('#viewbar [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  if (instant) {
    camera.position.set(...v.pos);
    controls.target.set(...v.target);
  } else flyTo(v.pos, v.target);
}
document.querySelectorAll('#viewbar [data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
setView('overview', true);

document.getElementById('btnShot').onclick = () => {
  render();
  const a = document.createElement('a');
  a.href = renderer.domElement.toDataURL('image/png');
  a.download = 'kid-gym.png';
  a.click();
};

// ---- keyboard ------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, select, textarea') || e.metaKey || e.ctrlKey) return;
  const id = store.selected;
  if (e.key === 'Escape') return store.select(null);
  if (!id) return;
  const step = e.shiftKey ? 0.5 : 1 / 12;
  const actions = {
    Delete: () => store.removeItem(id),
    Backspace: () => store.removeItem(id),
    r: () => editor.rotate(id, 90),
    R: () => editor.rotate(id, 90),
    q: () => editor.rotate(id, -15),
    e: () => editor.rotate(id, 15),
    d: () => editor.duplicate(id),
    f: () => {
      const c = editor.focusTarget(id);
      if (c) flyTo(camera.position.clone().sub(controls.target).add(c).toArray(), c.toArray(), 500);
    },
    ArrowLeft: () => editor.nudge(id, -step, 0),
    ArrowRight: () => editor.nudge(id, step, 0),
    ArrowUp: () => editor.nudge(id, 0, -step),
    ArrowDown: () => editor.nudge(id, 0, step),
  };
  const fn = actions[e.key];
  if (fn) {
    e.preventDefault();
    fn();
  }
});

// ---- toggles that don't need a rebuild -------------------------------------------
store.on('room', () => {
  setTreeVisible(room.dims, !!store.state.room.showDims);
  room.grid.visible = !!store.state.room.showGrid;
  editor.refresh();
});

// ---- loop ----------------------------------------------------------------------
function resize() {
  const { clientWidth: w, clientHeight: h } = stage;
  renderer.setSize(w, h, false);
  labels.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function render() {
  if (tween) {
    const t = Math.min(1, (performance.now() - tween.t0) / tween.ms);
    const k = ease(t);
    camera.position.lerpVectors(tween.fromP, tween.toP, k);
    controls.target.lerpVectors(tween.fromT, tween.toT, k);
    if (t >= 1) tween = null;
  }
  controls.update();
  if (camera.position.y < 0.4) camera.position.y = 0.4;
  room.update(camera);
  renderer.render(scene, camera);
  labels.render(scene, camera);
}
renderer.setAnimationLoop(render);

// Handy for poking at things from the devtools console.
Object.assign(window, { THREE, scene, camera, controls, store, editor, getRoom: () => room });
