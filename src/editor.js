// Builds equipment meshes from the store, handles picking/dragging, and draws
// swing-clearance zones + conflict warnings.
import * as THREE from 'three';
import { CATALOG, resolveParams, defaultParams } from './catalog.js';
import { store, newId } from './store.js';
import { disposeObject } from './room.js';
import { IN, fmtFtIn } from './units.js';

const DEG = Math.PI / 180;

export class Editor {
  constructor({ scene, camera, dom, controls, onHover, onBackgroundClick, hoverBackground }) {
    Object.assign(this, { scene, camera, dom, controls, onHover, onBackgroundClick, hoverBackground });
    this.items = new THREE.Group();
    this.items.name = 'equipment';
    this.overlay = new THREE.Group();
    this.overlay.name = 'overlay';
    scene.add(this.items, this.overlay);
    this.objects = new Map(); // id -> { group, sig }
    this.conflicts = new Map(); // id -> [message]
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffa51f);
    this.selBox.visible = false;
    scene.add(this.selBox);
    this.drag = null;
    this.down = null;

    dom.addEventListener('pointerdown', (e) => this.onDown(e));
    dom.addEventListener('pointermove', (e) => this.onMove(e));
    dom.addEventListener('pointerup', (e) => this.onUp(e));
    dom.addEventListener('pointerleave', () => this.onHover?.(null));

    store.on('items', () => this.sync());
    store.on('move', (id) => {
      const it = store.item(id);
      if (it && CATALOG[it.type].posAware) return this.sync(); // layout depends on where it sits
      this.place(it);
      this.refresh();
    });
    store.on('select', () => this.refresh());
    store.on('visibility', () => {
      for (const it of store.state.items) this.place(it);
      this.sync(); // a hidden platform no longer holds the net
    });
  }

  setRoom(ctx) {
    this.ctx = ctx;
    for (const id of [...this.objects.keys()]) this.dropObject(id);
    this.sync();
  }

  // ---- mesh lifecycle ------------------------------------------------------
  sync() {
    if (!this.ctx) return;
    const live = new Set();
    // Built platforms other gear can tie to (the cargo net's bottom).
    this.ctx.platforms = store.state.items
      .filter((it) => CATALOG[it.type].group === 'floor' && it.type === 'platform' && !it.hidden)
      .map((it) => {
        const p = resolveParams(it.type, it.params, this.ctx);
        return { id: it.id, ...this.rect(it), deck: p.height };
      });
    for (const it of store.state.items) {
      live.add(it.id);
      const e = CATALOG[it.type];
      if (e.posAware) this.constrain(it, it.x, it.z, { snap: false });
      const sig = it.type + JSON.stringify(it.params) + (e.posAware ? `@${it.x.toFixed(3)},${it.z.toFixed(3)},${it.rot}` : '') + (e.depends ? JSON.stringify(e.depends(this.ctx)) : '');
      const cur = this.objects.get(it.id);
      if (cur && cur.sig === sig) continue;
      if (cur) this.dropObject(it.id);
      const p = resolveParams(it.type, it.params, this.ctx);
      const g = e.build(p, this.ctx, it);
      g.traverse((o) => (o.userData.itemId = it.id));
      this.items.add(g);
      this.objects.set(it.id, { group: g, sig });
      this.constrain(it, it.x, it.z);
      this.place(it);
    }
    for (const id of [...this.objects.keys()]) if (!live.has(id)) this.dropObject(id);
    this.refresh();
  }

  dropObject(id) {
    const o = this.objects.get(id);
    if (!o) return;
    this.items.remove(o.group);
    disposeObject(o.group);
    this.objects.delete(id);
  }

  place(it) {
    const o = it && this.objects.get(it.id);
    if (!o) return;
    const e = CATALOG[it.type];
    const y = e.mount === 'ceiling' ? this.ctx.H : this.ctx.matTop;
    o.group.position.set(it.x, y, e.mount === 'wall' ? this.ctx.wallFace || 0 : it.z);
    o.group.rotation.y = e.mount === 'wall' ? 0 : -it.rot * DEG;
    o.group.visible = !it.hidden;
  }

  // ---- geometry helpers ----------------------------------------------------
  params(it) {
    return resolveParams(it.type, it.params, this.ctx);
  }

  /** Axis-aligned extent of the (rotated) footprint. */
  extent(it, fp) {
    const e = CATALOG[it.type];
    const f = fp || (e.footprint ? e.footprint(this.params(it)) : { w: 1, d: 1 });
    const a = e.mount === 'wall' ? 0 : it.rot * DEG;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return { w: f.w * c + f.d * s, d: f.w * s + f.d * c };
  }

  /** Clamp a proposed center into the room and apply snapping. Mutates the item. */
  constrain(it, x, z, { snap = true } = {}) {
    const { L, W, joistXs } = this.ctx;
    const e = CATALOG[it.type];
    if (e.orient) {
      // Gear that turns itself to face something (the cargo net faces its nearest wall).
      const r = e.orient({ ...it, x, z }, this.ctx, this.params(it));
      if (r != null && typeof r === 'object') {
        it.rot = r.rot;
        if (r.x != null) x = r.x;
        if (r.z != null) z = r.z;
      } else if (r != null) it.rot = r;
    }
    const ext = this.extent(it);
    const clamp = (v, half, max) => (half * 2 >= max ? max / 2 : Math.min(max - half, Math.max(half, v)));
    if (snap) {
      x = Math.round(x * 12) / 12;
      z = Math.round(z * 12) / 12;
    }
    x = clamp(x, ext.w / 2, L);
    if (e.mount === 'wall') {
      z = 0;
    } else {
      z = clamp(z, ext.d / 2, W);
    }
    if (e.snapJoist && joistXs.length) {
      x = joistXs.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
    }
    if (e.snapX) x = e.snapX(x, this.ctx, this.params(it), it);
    if (e.snapZ) z = e.snapZ(z, this.ctx, this.params(it));
    it.x = x;
    it.z = z;
    return it;
  }

  /** Floor-plan rectangle (AABB) an item occupies. Wall items (on the back stud wall) occupy z 0..d. */
  rect(it, fp) {
    const e = CATALOG[it.type];
    const own = !fp && e.floorRect?.(this.params(it), this.ctx, it); // gear that doesn't sit centered on its origin
    if (own) return own;
    const ext = this.extent(it, fp);
    if (e.mount === 'wall') return { x0: it.x - ext.w / 2, x1: it.x + ext.w / 2, z0: 0, z1: ext.d };
    return { x0: it.x - ext.w / 2, x1: it.x + ext.w / 2, z0: it.z - ext.d / 2, z1: it.z + ext.d / 2 };
  }

  // ---- overlays: selection box, swing zones, conflicts ---------------------
  refresh() {
    if (!this.ctx) return;
    const { L, W, matTop } = this.ctx;
    for (const c of [...this.overlay.children]) {
      this.overlay.remove(c);
      disposeObject(c);
    }
    this.conflicts.clear();
    const items = store.state.items.filter((it) => !it.hidden); // hidden gear is out of the room for now
    const add = (id, msg) => {
      if (!this.conflicts.has(id)) this.conflicts.set(id, []);
      this.conflicts.get(id).push(msg);
    };
    const name = (it) => CATALOG[it.type].name;
    const overlaps = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

    // Solid floor/wall pieces that something could hit.
    const obstacles = items
      .filter((it) => CATALOG[it.type].mount !== 'ceiling' && !CATALOG[it.type].scale)
      .map((it) => ({ it, r: this.rect(it), top: CATALOG[it.type].height?.(this.params(it), this.ctx) ?? 1 }));

    let k = 0;
    for (const it of items) {
      const e = CATALOG[it.type];
      if (e.mount !== 'ceiling') continue;
      const p = this.params(it);
      const lowest = e.lowest?.(p, this.ctx, it) ?? 0;
      if (e.zone) {
        const z = e.zone(p, this.ctx);
        const r = this.rect(it, z);
        let bad = false;
        if (r.x0 < -0.01 || r.x1 > L + 0.01 || r.z0 < -0.01 || r.z1 > W + 0.01) {
          bad = true;
          add(it.id, `Swing path reaches a wall (${zoneMsg(r, L, W)})`);
        }
        for (const ob of obstacles) {
          if (overlaps(r, ob.r) && ob.top > lowest - 0.5) {
            bad = true;
            add(it.id, `Swing path hits the ${name(ob.it).toLowerCase()}`);
            add(ob.it.id, `Sits in the ${name(it).toLowerCase()}'s swing path`);
          }
        }
        if (store.state.room.showZones || store.selected === it.id) this.drawZone(it, z, bad, matTop + 0.006 + k++ * 0.0015);
      }
      // Hanging gear directly over something tall.
      const fr = this.rect(it);
      for (const ob of obstacles) {
        if (!e.zone && overlaps(fr, ob.r) && ob.top > lowest - 0.25) {
          add(it.id, `Hangs into the ${name(ob.it).toLowerCase()}`);
        }
      }
    }
    // Swing paths overlapping other hanging gear.
    const hung = items
      .filter((it) => CATALOG[it.type].mount === 'ceiling')
      .map((it) => {
        const e = CATALOG[it.type];
        const p = this.params(it);
        return { it, zone: !!e.zone, r: this.rect(it, e.zone ? e.zone(p, this.ctx) : undefined) };
      });
    for (let i = 0; i < hung.length; i++)
      for (let j = i + 1; j < hung.length; j++) {
        const a = hung[i], b = hung[j];
        if ((a.zone || b.zone) && overlaps(a.r, b.r)) {
          add(a.it.id, `Swing path overlaps the ${name(b.it).toLowerCase()}`);
          add(b.it.id, `Swing path overlaps the ${name(a.it).toLowerCase()}`);
        }
      }

    // Floor items overlapping each other (pads stacked on purpose are fine to ignore).
    for (let i = 0; i < obstacles.length; i++)
      for (let j = i + 1; j < obstacles.length; j++) {
        const a = obstacles[i], b = obstacles[j];
        if (CATALOG[a.it.type].mount === 'wall' && CATALOG[b.it.type].mount === 'wall') {
          if (overlaps(a.r, b.r)) {
            add(a.it.id, `Overlaps the ${name(b.it).toLowerCase()}`);
            add(b.it.id, `Overlaps the ${name(a.it).toLowerCase()}`);
          }
          continue;
        }
        if (CATALOG[a.it.type].mount === 'wall' || CATALOG[b.it.type].mount === 'wall') continue;
        if (overlaps(a.r, b.r)) {
          add(a.it.id, `Overlaps the ${name(b.it).toLowerCase()}`);
          add(b.it.id, `Overlaps the ${name(a.it).toLowerCase()}`);
        }
      }

    // Selection highlight + footprint.
    const sel = store.selected && this.objects.get(store.selected);
    this.selBox.visible = !!sel;
    if (sel) {
      this.selBox.box.setFromObject(sel.group);
      const it = store.item(store.selected);
      const e = CATALOG[it.type];
      if (e.mount !== 'ceiling') this.drawFootprint(it);
      else this.drawDropLine(it);
    }
    store.emit('conflicts', this.conflicts);
  }

  drawZone(it, z, bad, y) {
    const color = bad ? '#ef4444' : '#16a34a';
    const geo = new THREE.PlaneGeometry(z.w, z.d);
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: bad ? 0.28 : 0.18, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2;
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color }));
    edge.rotation.x = -Math.PI / 2;
    const g = new THREE.Group();
    g.add(fill, edge);
    g.position.set(it.x, y, it.z);
    g.rotation.y = -it.rot * DEG;
    this.overlay.add(g);
  }

  drawFootprint(it) {
    const e = CATALOG[it.type];
    const f = e.footprint ? e.footprint(this.params(it)) : { w: 1, d: 1 };
    const geo = new THREE.PlaneGeometry(f.w, f.d);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#ffa51f' }));
    edge.rotation.x = -Math.PI / 2;
    const g = new THREE.Group();
    g.add(edge);
    g.position.set(it.x, this.ctx.matTop + 0.01, e.mount === 'wall' ? f.d / 2 : it.z);
    g.rotation.y = e.mount === 'wall' ? 0 : -it.rot * DEG;
    this.overlay.add(g);
  }

  drawDropLine(it) {
    const { H, matTop } = this.ctx;
    const pts = [new THREE.Vector3(it.x, H, it.z), new THREE.Vector3(it.x, matTop, it.z)];
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineDashedMaterial({ color: '#ffa51f', dashSize: 0.25, gapSize: 0.15 }),
    );
    line.computeLineDistances();
    const dot = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.22, 24), new THREE.MeshBasicMaterial({ color: '#ffa51f' }));
    dot.rotation.x = -Math.PI / 2;
    dot.position.set(it.x, matTop + 0.01, it.z);
    this.overlay.add(line, dot);
  }

  // ---- actions -------------------------------------------------------------
  add(type) {
    const e = CATALOG[type];
    const { L, W, joistXs } = this.ctx;
    const it = { id: newId(), type, x: L / 2, z: e.mount === 'wall' ? 0 : W / 2, rot: 0, params: defaultParams(type, this.ctx) };
    if (e.mount === 'ceiling' && joistXs.length) it.x = joistXs[Math.floor(joistXs.length / 2)];
    this.constrain(it, it.x, it.z);
    store.addItem(it);
    return it;
  }

  duplicate(id) {
    const src = store.item(id);
    if (!src) return;
    const it = { ...structuredClone(src), id: newId() };
    const e = CATALOG[it.type];
    const step = e.snapJoist ? (this.ctx.spacingIn * IN) * 2 : 1;
    this.constrain(it, it.x + step, it.z + (e.mount === 'floor' ? 1 : 0));
    store.addItem(it);
  }

  rotate(id, deg) {
    const it = store.item(id);
    if (!it || CATALOG[it.type].mount === 'wall') return;
    it.rot = (((it.rot + deg) % 360) + 360) % 360;
    this.constrain(it, it.x, it.z, { snap: false });
    store.moved(id);
  }

  nudge(id, dx, dz) {
    const it = store.item(id);
    if (!it) return;
    const e = CATALOG[it.type];
    if (e.snapJoist && dx) {
      // Hop to the next joist in that direction.
      const xs = this.ctx.joistXs;
      const i = xs.indexOf(it.x);
      const j = Math.min(xs.length - 1, Math.max(0, (i < 0 ? 0 : i) + Math.sign(dx)));
      it.x = xs[j];
      this.constrain(it, it.x, it.z + dz, { snap: false });
    } else {
      this.constrain(it, it.x + dx, it.z + dz, { snap: false });
    }
    store.moved(id);
  }

  setPosition(id, x, z) {
    const it = store.item(id);
    if (!it) return;
    this.constrain(it, x, z, { snap: false });
    store.moved(id);
  }

  focusTarget(id) {
    const o = this.objects.get(id);
    if (!o) return null;
    return new THREE.Box3().setFromObject(o.group).getCenter(new THREE.Vector3());
  }

  // ---- pointer -------------------------------------------------------------
  setNdc(e) {
    const r = this.dom.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
  }

  pick() {
    const hit = this.ray
      .intersectObjects(this.items.children.filter((g) => g.visible), true)
      .find((h) => h.object.userData.itemId);
    return hit || null;
  }

  onDown(e) {
    if (e.button !== 0) return;
    this.setNdc(e);
    const hit = this.pick();
    this.down = { x: e.clientX, y: e.clientY, hit: !!hit };
    if (!hit) return;
    const id = hit.object.userData.itemId;
    const it = store.item(id);
    if (store.selected !== id) store.select(id);
    const mount = CATALOG[it.type].mount;
    const plane =
      mount === 'wall' ? new THREE.Plane(new THREE.Vector3(0, 0, 1), -hit.point.z) : new THREE.Plane(new THREE.Vector3(0, 1, 0), -hit.point.y);
    this.drag = { id, plane, off: new THREE.Vector2(it.x - hit.point.x, it.z - hit.point.z), moved: false };
    this.controls.enabled = false;
    this.dom.setPointerCapture(e.pointerId);
  }

  onMove(e) {
    this.setNdc(e);
    if (this.drag) {
      const p = new THREE.Vector3();
      if (!this.ray.ray.intersectPlane(this.drag.plane, p)) return;
      const it = store.item(this.drag.id);
      this.constrain(it, p.x + this.drag.off.x, p.z + this.drag.off.y, { snap: !e.altKey });
      this.drag.moved = true;
      store.moved(it.id);
      this.dom.style.cursor = 'grabbing';
      return;
    }
    const hit = this.pick();
    const bg = hit ? null : this.hoverBackground?.(this.ray);
    this.dom.style.cursor = hit || bg ? 'pointer' : '';
    if (bg) return this.onHover?.({ text: bg });
    // Floor readout.
    const fp = new THREE.Vector3();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(this.ctx?.matTop ?? 0));
    if (this.ctx && this.ray.ray.intersectPlane(plane, fp) && fp.x >= 0 && fp.x <= this.ctx.L && fp.z >= 0 && fp.z <= this.ctx.W) {
      this.onHover?.({ x: fp.x, z: fp.z, item: hit ? store.item(hit.object.userData.itemId) : null });
    } else this.onHover?.(hit ? { item: store.item(hit.object.userData.itemId) } : null);
  }

  onUp(e) {
    if (this.drag) {
      this.dom.releasePointerCapture?.(e.pointerId);
      this.drag = null;
      this.controls.enabled = true;
      this.dom.style.cursor = '';
    } else if (this.down && !this.down.hit) {
      const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
      if (moved < 5) {
        this.setNdc(e);
        if (!this.onBackgroundClick?.(this.ray)) store.select(null);
      }
    }
    this.down = null;
  }
}

function zoneMsg(r, L, W) {
  const over = [];
  if (r.z0 < 0) over.push(`back wall by ${fmtFtIn(-r.z0)}`);
  if (r.z1 > W) over.push(`open side by ${fmtFtIn(r.z1 - W)}`);
  if (r.x0 < 0) over.push(`left end by ${fmtFtIn(-r.x0)}`);
  if (r.x1 > L) over.push(`right end by ${fmtFtIn(r.x1 - L)}`);
  return over.join(', ');
}
