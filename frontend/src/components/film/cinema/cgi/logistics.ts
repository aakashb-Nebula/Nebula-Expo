/**
 * Logistics / warehousing: Stock & reorder · Pick & pack · Dispatch & e-way bill · Shipment tracking.
 * Built from the sector's own records (inventory records, dock schedules, gate logs, TMS, shipment planning):
 *   Stock       selective pallet racking (blue frames, orange beams) along an aisle; a reach truck puts a pallet away.
 *   Pick & pack packing benches with scale, label printer and screen; cartons ride a powered roller line.
 *   Dispatch    a loading dock with levellers and bumpers; two trailers backed on; pallets staged by the dispatch desk.
 *   Tracking    the gatehouse barrier rises for a departing truck; its route is traced to the next stop, live.
 */
import { THREE, type O3, box, cyl, rod, group, paint, metal, glass, glow, blob, pad, screen, many, mx, palletGeo, cartonsGeo, cycle, ease, clamp01, accentGlow, rubber, wheel, clipTo } from './kit';
import { C, truck } from './parts';
import { floorMaterial, ZX } from './machining';
import type { CgiScene } from './engine';

const LEVELS = [0.2, 1.95, 3.7, 5.45];

/** a single-deep selective rack row running along z, faces at ±x */
function rackRow(p: O3, x: number, z0: number, bays: number, bay: number, depth = 1.25, height = 7.2) {
  const g = group(p, x, 0, 0);
  const blue = paint(C.rackBlue, 0.42, 0.35);
  const orange = paint(C.orange, 0.4, 0.3);
  for (let i = 0; i <= bays; i++) {
    const z = z0 + i * bay;
    for (const s of [-1, 1]) box(g, 0.1, height, 0.1, blue, s * depth / 2, 0, z);
    for (let k = 0; k < 6; k++) rod(g, [-depth / 2, k * 1.15 + 0.2, z], [depth / 2, k * 1.15 + 0.95, z], 0.025, blue, 6);
    for (const s of [-1, 1]) box(g, 0.24, 0.03, 0.2, metal(0x9aa3a8, 0.4), s * depth / 2, 0, z);
  }
  for (const y of LEVELS.slice(1)) for (const s of [-1, 1]) box(g, 0.08, 0.14, bays * bay, orange, s * depth / 2, y - 0.14, z0 + (bays * bay) / 2);
  return g;
}

/** a reach truck (forks along +x), mast with an inner stage that rises */
function reachTruck(p: O3) {
  const g = group(p);
  const body = paint(C.white, 0.36, 0.1);
  const dark = paint(C.graphite, 0.5, 0.3);
  box(g, 1.3, 1.05, 1.15, body, -0.55, 0.12, 0, 0.14);
  box(g, 0.9, 0.08, 1.1, dark, -0.2, 1.17, 0, 0.03);
  box(g, 0.08, 1.2, 1.0, dark, -1.16, 1.17, 0, 0.03);
  for (const s of [-1, 1]) {
    rod(g, [-1.15, 1.2, s * 0.5], [-1.15, 2.4, s * 0.5], 0.035, dark);
    rod(g, [0.05, 1.2, s * 0.5], [0.05, 2.4, s * 0.5], 0.035, dark);
    box(g, 1.0, 0.08, 0.12, metal(0x8e979d, 0.35), 0.75, 0.04, s * 0.48); // straddle legs
    cyl(g, 0.11, 0.1, rubber(), 1.2, 0.11, s * 0.48, 'z', 16);
  }
  box(g, 1.3, 0.05, 1.15, dark, -0.55, 2.4, 0, 0.02);
  cyl(g, 0.06, 0.07, glow(0xffa53a, 1.6), -0.9, 2.45, 0.4);
  const mm = metal(0x3a4247, 0.42);
  const outer = group(g, 0.25, 0, 0);
  for (const s of [-1, 1]) box(outer, 0.12, 3.2, 0.1, mm, 0, 0.1, s * 0.38);
  box(outer, 0.12, 0.1, 0.86, mm, 0, 3.2, 0);
  const inner = group(outer, 0.08, 0, 0);
  for (const s of [-1, 1]) box(inner, 0.08, 3.0, 0.08, mm, 0, 0.2, s * 0.3);
  box(inner, 0.08, 0.08, 0.7, mm, 0, 3.15, 0);
  const car = group(inner, 0.1, 0.25, 0);
  box(car, 0.08, 0.7, 0.9, mm, 0, 0, 0);
  for (const s of [-1, 1]) box(car, 1.2, 0.05, 0.1, mm, 0.62, 0, s * 0.28);
  const load = group(car, 0.66, 0.05, 0);
  const pm = new THREE.Mesh(palletGeo(), paint(C.wood, 0.82, 0));
  pm.castShadow = true;
  load.add(pm);
  const cm = new THREE.Mesh(cartonsGeo(2), paint(0x6f9fc6, 0.7, 0));
  cm.position.y = 0.225;
  cm.castShadow = true;
  load.add(cm);
  blob(g, 2.8, 1.6, 0, 0, 0.45);
  return { g, inner, car, load };
}

/** a box semi-trailer, rear (doors open) at +z */
function trailer(p: O3, x: number, z: number) {
  const g = group(p, x, -0.18, z); // stands on the yard outside the building floor
  const body = paint(C.white, 0.34, 0.12);
  const dark = paint(C.graphite, 0.5, 0.3);
  box(g, 2.5, 2.7, 9.0, body, 0, 1.25, -4.5, 0.05);
  for (let i = 0; i < 12; i++) box(g, 2.54, 0.04, 0.04, paint(0xd4dadd, 0.4, 0.3), 0, 1.3 + i * 0.22, -0.04);
  box(g, 2.3, 2.5, 0.05, paint(0x4a5257, 0.7, 0.1), 0, 1.35, -0.08); // the open load space, dark inside
  for (const s of [-1, 1]) {
    const door = box(g, 1.22, 2.6, 0.06, body, s * 1.86, 1.3, 0.55);
    door.rotation.y = s * 1.45;
  }
  box(g, 2.2, 0.5, 8.4, dark, 0, 0.75, -4.6);
  for (const az of [-1.4, -2.7]) for (const s of [-1, 1]) {
    const w = wheel(g, 0.5, 0.36, s * 0.95, 0.5, az, 0xc9cfd3);
    void w;
  }
  box(g, 2.5, 0.12, 0.1, glow(0xd8344a, 1.0), 0, 1.12, 0.03);
  for (const s of [-1, 1]) rod(g, [s * 0.8, 0, -7.6], [s * 0.8, 1.05, -7.6], 0.06, dark);
  blob(g, 3.4, 10, 0, -4.4, 0.5);
  return g;
}

export function buildLogistics(): CgiScene {
  const root = group(null);
  const zones = [0, 1, 2, 3].map(() => group(root));
  const floorM = floorMaterial('#3a4248');
  zones.forEach((z: O3, i: number) => pad(z, 12.6, 12, ZX[i], -1, floorM));
  const wood = paint(C.wood, 0.82, 0);
  const cartonCols = [0xc39a6b, 0x6f9fc6, 0xd9cfbf, 0xb7c9a6];

  // --- stock: two rack rows with an aisle between, fully stocked (instanced)
  const z0 = zones[0];
  const bays = 3;
  const bay = 2.9;
  const zStart = -6.2;
  const rows = [ZX[0] - 3.2, ZX[0] + 2.2];
  rows.forEach((x) => rackRow(z0, x, zStart, bays, bay));
  const pal: O3[] = [];
  const loads: O3[][] = [[], [], [], []];
  rows.forEach((x, ri) => {
    for (let b = 0; b < bays; b++) for (let l = 0; l < LEVELS.length; l++) for (let k = 0; k < 2; k++) {
      if (ri === 1 && b === 1 && l === 2 && k === 0) continue; // the slot the reach truck fills
      const z = zStart + b * bay + 0.75 + k * 1.4;
      pal.push(mx(x, LEVELS[l], z, 0));
      loads[(b + l + k + ri) % 4].push(mx(x, LEVELS[l] + 0.225, z, 0, [1, 0.88 + ((b * 3 + l + k) % 3) * 0.12, 1]));
    }
  });
  many(z0, palletGeo(), wood, pal);
  loads.forEach((l, i) => l.length && many(z0, cartonsGeo(2), paint(cartonCols[i], 0.78, 0), l));
  const rt = reachTruck(z0);
  const slot = { x: rows[1] - 0.2, z: zStart + 1 * bay + 0.75, y: LEVELS[2] };
  const placedSlot = group(z0, rows[1], LEVELS[2], slot.z);
  const ps = new THREE.Mesh(palletGeo(), wood);
  ps.castShadow = true;
  placedSlot.add(ps);
  const pc = new THREE.Mesh(cartonsGeo(2), paint(0x6f9fc6, 0.7, 0));
  pc.position.y = 0.225;
  pc.castShadow = true;
  placedSlot.add(pc);

  // --- pick & pack: two packing benches, a powered roller line running to the dock
  const z1 = zones[1];
  const bench = (x: number, z: number) => {
    const g = group(z1, x, 0, z);
    const fr = metal(0x9aa3a8, 0.35);
    for (const [a, b] of [[-1.2, -0.5], [1.2, -0.5], [-1.2, 0.5], [1.2, 0.5]]) box(g, 0.08, 1.0, 0.08, fr, a, 0, b);
    box(g, 2.6, 0.08, 1.2, paint(0xd8cdb8, 0.6, 0), 0, 1.0, 0, 0.02);
    box(g, 2.6, 0.06, 0.5, metal(0xb9c1c7, 0.35), 0, 0.3, 0);
    rod(g, [-1.2, 1.08, -0.55], [-1.2, 2.4, -0.55], 0.04, fr);
    rod(g, [1.2, 1.08, -0.55], [1.2, 2.4, -0.55], 0.04, fr);
    box(g, 2.5, 0.05, 0.4, fr, 0, 2.4, -0.45);
    box(g, 0.5, 0.06, 0.45, metal(0xc8ced2, 0.25), -0.7, 1.08, 0.1, 0.02); // scale
    box(g, 0.32, 0.26, 0.38, paint(0xe7ebee, 0.4, 0.05), 0.75, 1.08, -0.25, 0.03); // label printer
    const scr = screen(160, 100, (c) => {
      c.fillStyle = '#0b141a';
      c.fillRect(0, 0, 160, 100);
      c.fillStyle = '#5fc9c0';
      c.fillRect(10, 12, 90, 8);
      c.fillStyle = 'rgba(159,179,189,0.6)';
      for (let i = 0; i < 4; i++) c.fillRect(10, 30 + i * 14, 120 - i * 18, 6);
      c.fillStyle = '#3fd18a';
      c.fillRect(120, 76, 30, 12);
    }, 1);
    scr.update(0);
    const sg = group(g, 0.1, 1.55, -0.45);
    box(sg, 0.64, 0.42, 0.05, paint(0x22272a, 0.4, 0.3), 0, 0, 0, 0.02);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.36), scr.mat);
    sm.position.set(0, 0.21, 0.03);
    sg.add(sm);
    box(g, 0.58, 0.32, 0.42, paint(C.kraft, 0.86, 0), 0.0, 1.08, 0.15, 0.01);
    blob(g, 3.4, 2, 0, 0, 0.4);
  };
  bench(ZX[1] - 2.6, -2.6);
  bench(ZX[1] + 2.0, -2.6);
  // carton flow rack behind the benches
  const flow = group(z1, ZX[1] - 0.3, 0, -5.6);
  for (const s of [-1, 1]) for (const zz of [-0.5, 0.5]) box(flow, 0.08, 2.6, 0.08, metal(0x9aa3a8, 0.35), s * 3.2, 0, zz);
  for (let l = 0; l < 3; l++) {
    const shelf = box(flow, 6.4, 0.05, 1.1, metal(0xb9c1c7, 0.35), 0, 0.5 + l * 0.75, 0);
    shelf.rotation.x = -0.12;
    for (let i = 0; i < 9; i++) box(flow, 0.6, 0.36, 0.5, paint(cartonCols[(i + l) % 4], 0.8, 0), -2.9 + i * 0.72, 0.6 + l * 0.75, 0.05, 0.01);
  }
  // powered roller line (front), from pick & pack to the dock
  const LINE_Z = 3.2;
  const LINE_TOP = 1.0;
  const lx0 = ZX[1] - 5.6;
  const lx1 = ZX[2] + 1.0;
  const rollers: O3[] = [];
  for (let x = lx0; x <= lx1; x += 0.32) rollers.push(mx(x, LINE_TOP - 0.06, LINE_Z, 0, 1));
  const rgeo = new THREE.CylinderGeometry(0.06, 0.06, 1.1, 12).rotateX(Math.PI / 2);
  many(zones[1], rgeo, metal(0xc5ccd1, 0.25), rollers, false);
  for (const s of [-1, 1]) box(zones[1], lx1 - lx0, 0.22, 0.08, metal(C.alu, 0.3), (lx0 + lx1) / 2, LINE_TOP - 0.2, LINE_Z + s * 0.6);
  for (let x = lx0 + 0.4; x < lx1; x += 2.6) for (const s of [-1, 1]) box(zones[1], 0.08, LINE_TOP - 0.2, 0.08, metal(C.alu, 0.3), x, 0, LINE_Z + s * 0.55);
  blob(zones[1], lx1 - lx0 + 1, 2.2, (lx0 + lx1) / 2, LINE_Z, 0.3);
  const lineCartons = Array.from({ length: 9 }, (_, i) => box(zones[1], 0.62, 0.42, 0.5, paint(cartonCols[i % 4], 0.84, 0), 0, 0, 0, 0.01));

  // --- dispatch: dock edge with levellers, two trailers backed on, pallets staged, the dispatch desk
  const z2 = zones[2];
  const dockM = paint(0x4a5258, 0.7, 0.1);
  box(z2, 12.2, 1.2, 0.6, dockM, ZX[2], 0, -4.6, 0.03);
  [-2.6, 2.6].forEach((dx) => {
    const x = ZX[2] + dx;
    box(z2, 2.2, 0.06, 1.6, metal(0x7d878e, 0.4), x, 1.2, -5.2);
    for (const s of [-1, 1]) box(z2, 0.25, 0.4, 0.25, paint(0x1d2124, 0.8, 0), x + s * 1.2, 0.6, -4.25, 0.04);
    cyl(z2, 0.1, 0.2, glow(0x3fd18a, 1.8), x + 1.4, 2.6, -4.45, 'z', 16);
    trailer(z2, x, -5.6);
  });
  for (let i = 0; i < 3; i++) {
    const g = group(z2, ZX[2] - 3.4 + i * 2.2, 0, -1.6);
    const pm = new THREE.Mesh(palletGeo(), wood);
    pm.castShadow = pm.receiveShadow = true;
    g.add(pm);
    const cm = new THREE.Mesh(cartonsGeo(3 - (i % 2)), paint(cartonCols[i], 0.8, 0));
    cm.position.y = 0.225;
    cm.castShadow = true;
    g.add(cm);
    const wrap = box(g, 1.62, (3 - (i % 2)) * 0.5 - 0.04, 1.2, glass(0xe8f2f6, 0.16), 0, 0.235, 0);
    wrap.castShadow = false;
  }
  const desk = group(z2, ZX[2] + 3.8, 0, 0.4);
  box(desk, 1.6, 1.05, 0.8, paint(0xdfe4e6, 0.4, 0.05), 0, 0, 0, 0.04);
  const ewb = screen(200, 130, (c, t) => {
    c.fillStyle = '#0b141a';
    c.fillRect(0, 0, 200, 130);
    c.fillStyle = '#9fb3bd';
    c.font = 'bold 13px monospace';
    c.fillText('DISPATCH', 12, 22);
    c.fillStyle = 'rgba(159,179,189,0.55)';
    for (let i = 0; i < 4; i++) c.fillRect(12, 34 + i * 16, 110 + ((i * 37) % 50), 7);
    const ok = cycle(t, 6) > 0.5;
    c.fillStyle = ok ? '#3fd18a' : '#f0b429';
    c.fillRect(12, 104, 70, 14);
  }, 4);
  const dg = group(desk, 0, 1.05, -0.1);
  dg.rotation.x = -0.35;
  box(dg, 0.75, 0.5, 0.05, paint(0x22272a, 0.4, 0.3), 0, 0, 0, 0.02);
  const dm = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.44), ewb.mat);
  dm.position.set(0, 0.25, 0.03);
  dg.add(dm);

  // --- tracking: gatehouse with a boom barrier, the road out, a truck leaving, its route traced
  const z3 = zones[3];
  const roadM = paint(0x2a2f33, 0.86, 0.02);
  box(z3, 12.6, 0.03, 3.6, roadM, ZX[3], 0, 1.6);
  for (let i = 0; i < 6; i++) box(z3, 1.0, 0.01, 0.12, paint(0xe9edf0, 0.6, 0), ZX[3] - 5 + i * 2, 0.03, 1.6);
  const gate = group(z3, ZX[3] - 2.0, 0, -0.9);
  box(gate, 2.0, 2.6, 1.8, paint(C.white, 0.38, 0.08), 0, 0, -0.6, 0.08);
  box(gate, 2.2, 0.15, 2.0, paint(C.graphite, 0.5, 0.3), 0, 2.6, -0.6, 0.04);
  box(gate, 1.4, 0.9, 0.04, glass(0x9fbfd0, 0.5), 0, 1.2, 0.31);
  box(gate, 0.4, 1.1, 0.4, paint(C.safety, 0.4, 0.1), 1.3, 0, 0.8, 0.04);
  const boom = group(gate, 1.3, 1.0, 0.8);
  boom.rotation.y = -Math.PI / 2;
  const arm = box(boom, 4.2, 0.12, 0.12, paint(0xf2f4f5, 0.4, 0.05), 2.1, -0.06, 0);
  for (let i = 0; i < 4; i++) box(boom, 0.4, 0.125, 0.125, paint(0xd8344a, 0.45, 0), 0.6 + i * 1.0, -0.06, 0);
  void arm;
  const lorry = truck(z3, 0, 1.6, 0, 0xe7ebee, 0xdfe4e6, false);
  lorry.scale.setScalar(0.62);
  clipTo(lorry, [new THREE.Plane(new THREE.Vector3(-1, 0, 0), ZX[3] + 6.3)]);
  // the route: from the dock, out of the gate, to the next stop (a light travelling along it)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(ZX[2] + 2.6, 0.5, -3.5),
    new THREE.Vector3(ZX[2] + 3.6, 0.5, 1.6),
    new THREE.Vector3(ZX[3] - 1.0, 0.6, 1.6),
    new THREE.Vector3(ZX[3] + 3.0, 2.2, -0.5),
    new THREE.Vector3(ZX[3] + 4.6, 4.2, -4.5),
  ]);
  const route = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.06, 8), accentGlow());
  z3.add(route);
  const pin = group(z3, ZX[3] + 4.6, 4.2, -4.5);
  cyl(pin, 0.35, 0.1, accentGlow(), 0, 0, 0, 'y', 32);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
  pin.add(ring);
  const packets = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), glow(0xffd36a, 3));
    z3.add(m);
    return m;
  });

  zones.forEach((z: O3) => (z.userData.h = 8));
  return {
    root,
    zones,
    anchors: [[ZX[0] - 0.5, 0, -1.5], [ZX[1], 0, -2.6], [ZX[2], 0, -3], [ZX[3] - 1, 0, -0.5]],
    labelH: [10, 10, 10, 10],
    update(t: number) {
      // reach truck: drive up the aisle, raise, reach into the slot, lower the pallet, retract, lower, return
      const c = cycle(t, 11);
      const seg = (a: number, b: number) => ease(clamp01((c - a) / (b - a)));
      const zA = 3.0;
      const drive = seg(0.0, 0.13) - seg(0.86, 0.98);
      const turn = seg(0.13, 0.2) - seg(0.8, 0.86);
      rt.g.position.set(ZX[0] - 0.7, 0, zA + (slot.z - zA) * drive);
      rt.g.rotation.y = (Math.PI / 2) * (1 - turn);
      const raise = seg(0.2, 0.32) - seg(0.62, 0.78);
      const lift = (slot.y + 0.12) * raise;
      rt.inner.position.y = Math.min(lift, 2.8) * 0.55;
      rt.car.position.y = 0.25 + lift - rt.inner.position.y;
      const reach = seg(0.32, 0.4) - seg(0.5, 0.6);
      rt.car.position.x = 0.1 + reach * 1.8;
      const set = c > 0.45 && c < 0.97;
      rt.load.visible = !set;
      placedSlot.visible = set;
      // cartons on the roller line
      lineCartons.forEach((m: O3, i: number) => {
        const ph = (t * 0.09 + i / lineCartons.length) % 1;
        m.position.set(lx0 + 0.4 + ph * (lx1 - lx0 - 0.8), LINE_TOP + 0.21, LINE_Z);
      });
      ewb.update(t);
      // a truck leaves through the gate; the barrier lifts as it comes, drops after it
      // gate log checked, barrier up (0.6-1.2 s), the truck leaves (1.4-5.4 s), barrier down behind it
      const go = ease(clamp01((t - 1.4) / 4.0));
      const tx = ZX[3] - 3.4 + go * 13;
      lorry.position.set(tx, 0.03, 1.6);
      lorry.visible = t < 30;
      const up = ease(clamp01((t - 0.6) / 0.6)) - ease(clamp01((t - 4.6) / 0.8));
      boom.rotation.z = 1.35 * up;
      packets.forEach((m: O3, i: number) => m.position.copy(curve.getPointAt((t * 0.12 + i / 3) % 1)));
      ring.scale.setScalar(1 + 0.6 * cycle(t, 1.6));
      ring.material.opacity = 0.6 * (1 - cycle(t, 1.6));
    },
  };
}
