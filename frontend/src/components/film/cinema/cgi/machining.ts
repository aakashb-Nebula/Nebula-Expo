/**
 * Manufacturing (machining family): Machining · Assembly · Quality check · Dispatch.
 *   Machining   two vertical machining centres; through the door glass the spindle steps down and the table feeds
 *               the workpiece under it; the control screen draws the toolpath; the stack light shows green.
 *   Assembly    a six-axis robot takes a machined part from the cell's output tray and places it on the line.
 *   Quality     a vision arch scans every part on the line; behind it a bridge CMM probes a part on its granite table.
 *   Dispatch    finished cartons on pallets; a forklift carries a pallet to the dispatch lane and returns.
 */
import { THREE, type O3, box, cyl, rod, group, paint, metal, glass, glow, blob, pad, screen, sphere, speckle, cycle, ease, clamp01, accentGlow } from './kit';
import { C, conveyor, pallet, load, forklift, robot } from './parts';
import type { CgiScene } from './engine';

const BELT_Z = 7.2;
const BELT_TOP = 1.45;
const PART = { w: 0.78, h: 0.42, d: 0.62 };

function partMesh(p: O3) {
  const g = group(p);
  const al = metal(0xd3d9dd, 0.24);
  box(g, PART.w, PART.h, PART.d, al, 0, 0, 0, 0.04);
  cyl(g, 0.2, 0.22, metal(0xe4e8ea, 0.18), 0.12, PART.h, 0, 'y', 28);
  cyl(g, 0.11, 0.02, paint(0x30363a, 0.5, 0.5), 0.12, PART.h + 0.215, 0, 'y', 20);
  return g;
}

/** a vertical machining centre, front (doors) facing +z */
function vmc(p: O3, x: number, z: number, phase: number) {
  const g = group(p, x, 0, z);
  const shell = paint(C.white, 0.36, 0.08);
  const dark = paint(C.graphite, 0.48, 0.3);
  const W = 5.0, H = 4.2, D = 4.0;
  box(g, W + 0.1, 0.5, D, dark, 0, 0, 0, 0.05);
  // enclosure panels (open front so the work is seen through the glass)
  box(g, 0.12, H, D, shell, -W / 2, 0.5, 0, 0.04);
  box(g, 0.12, H, D, shell, W / 2, 0.5, 0, 0.04);
  box(g, W, H, 0.12, shell, 0, 0.5, -D / 2 + 0.06, 0.04);
  box(g, W + 0.12, 0.14, D, shell, 0, 0.5 + H, 0, 0.05);
  box(g, 2.3, 1.1, 1.7, shell, -0.2, 0.64 + H, -1.0, 0.12); // spindle column housing on the roof
  box(g, W, 0.95, 0.14, shell, 0, 0.5, D / 2 - 0.07, 0.04); // front apron
  box(g, W, 0.85, 0.14, shell, 0, 0.5 + H - 0.85, D / 2 - 0.07, 0.04); // header
  box(g, W - 0.4, 0.06, 0.02, accentGlow(), 0, 0.5 + H - 0.32, D / 2 + 0.005);
  // two sliding doors with framed windows
  const glassM = glass(0xc7dce6, 0.2);
  for (const s of [-1, 1]) {
    const dx = s * 1.18;
    const fr = paint(0xd6dcdf, 0.34, 0.15);
    const y0 = 1.45, h = H - 1.5;
    box(g, 2.3, 0.14, 0.12, fr, dx, y0 - 0.14, D / 2 + 0.03);
    box(g, 2.3, 0.14, 0.12, fr, dx, y0 + h - 0.42, D / 2 + 0.03);
    for (const e of [-1, 1]) box(g, 0.14, h - 0.28, 0.12, fr, dx + e * 1.08, y0, D / 2 + 0.03);
    const pane = box(g, 2.05, h - 0.42, 0.03, glassM, dx, y0, D / 2 + 0.04);
    pane.castShadow = false;
    box(g, 0.06, 0.8, 0.1, metal(0xb8c0c6, 0.25), dx - s * 0.9, y0 + 0.6, D / 2 + 0.14, 0.02);
  }
  // inside: bed, saddle and table with a vise and workpiece, the column and spindle head
  box(g, W - 0.4, 0.55, D - 0.6, paint(0x3b4348, 0.55, 0.4), 0, 0.5, 0.0);
  box(g, 3.4, 0.22, 1.5, paint(0x4c565c, 0.45, 0.5), 0, 1.05, 0.55);
  const table = group(g, 0, 1.27, 0.55);
  box(table, 3.2, 0.3, 1.25, metal(0x7d878e, 0.34), 0, 0, 0);
  for (let i = 0; i < 3; i++) box(table, 3.1, 0.02, 0.06, paint(0x22272a, 0.6, 0.4), 0, 0.3, -0.38 + i * 0.38);
  box(table, 1.0, 0.32, 0.62, paint(0x2f6f8f, 0.4, 0.4), 0, 0.3, 0, 0.03);
  const work = box(table, 0.62, 0.36, 0.42, metal(0xdfe4e7, 0.2), 0, 0.62, 0, 0.02);
  box(g, 1.5, 2.9, 1.1, paint(0x50595f, 0.45, 0.45), 0, 1.05, -1.25, 0.04);
  const head = group(g, 0, 3.63, 0.35);
  box(head, 1.0, 1.0, 1.5, paint(0x5f696f, 0.42, 0.5), 0, 0, -0.35, 0.06);
  cyl(head, 0.24, 0.46, metal(0xc5ccd1, 0.22), 0, -0.46, 0.2, 'y', 28);
  cyl(head, 0.15, 0.24, metal(0x8e979d, 0.3), 0, -0.68, 0.2, 'y', 24, 0.22);
  const tool = cyl(head, 0.045, 0.42, metal(0xe9c46a, 0.25), 0, -1.08, 0.2, 'y', 12);
  const spark = sphere(head, 0.1, glow(0x9be7ff, 3.0), 0, -1.12, 0.2);
  spark.castShadow = false;
  const lamp = new THREE.PointLight(0xdff4ff, 9, 5.5, 1.6);
  lamp.position.set(0, 4.1, 0.6);
  g.add(lamp);
  // operator panel on a swing arm (its screen draws the toolpath), and a stack light
  const arm = group(g, W / 2 + 0.25, 0, 1.4);
  rod(arm, [0, 3.9, -0.9], [0.4, 3.9, 0], 0.06, dark);
  const panel = group(arm, 0.4, 2.35, 0.2);
  panel.rotation.y = -0.5;
  box(panel, 1.05, 1.5, 0.18, paint(0x3a4247, 0.4, 0.3), 0, 0, 0, 0.05);
  const scr = screen(256, 192, (c, t) => {
    c.fillStyle = '#0b141a';
    c.fillRect(0, 0, 256, 192);
    c.strokeStyle = 'rgba(95,201,192,0.35)';
    c.lineWidth = 1;
    for (let i = 0; i < 6; i++) c.strokeRect(20 + i * 10, 26 + i * 9, 150 - i * 20, 110 - i * 18);
    const k = cycle(t, 9, phase) * 6;
    c.strokeStyle = '#5fe0c8';
    c.lineWidth = 2.5;
    c.beginPath();
    for (let i = 0; i <= Math.floor(k * 40); i++) {
      const ring = Math.floor(i / 40);
      const f = (i % 40) / 40;
      const x0 = 20 + ring * 10, y0 = 26 + ring * 9, w = 150 - ring * 20, h = 110 - ring * 18;
      const per = f * 4;
      const [px, py] = per < 1 ? [x0 + w * per, y0] : per < 2 ? [x0 + w, y0 + h * (per - 1)] : per < 3 ? [x0 + w * (3 - per), y0 + h] : [x0, y0 + h * (4 - per)];
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.stroke();
    c.fillStyle = '#9fb3bd';
    c.font = '13px monospace';
    ['G01 X42.0 Y18.5', 'F1200 S8000', 'T04 D12 EM'].forEach((s, i) => c.fillText(s, 184 - 0, 40 + i * 22, 70));
    c.fillStyle = '#3fd18a';
    c.fillRect(184, 150, 56, 14);
  });
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.62), scr.mat);
  sm.position.set(0, 0.95, 0.1);
  panel.add(sm);
  for (let i = 0; i < 12; i++) box(panel, 0.1, 0.04, 0.04, paint(0x22272a, 0.5, 0.2), -0.3 + (i % 4) * 0.2, 0.18 + Math.floor(i / 4) * 0.12, 0.09);
  const tower = group(g, W / 2 - 0.3, 0.64 + H, -D / 2 + 0.4);
  rod(tower, [0, 0, 0], [0, 0.5, 0], 0.03, dark);
  [0x2fd27a, 0xf0b429, 0xe0524a].forEach((c, i) => cyl(tower, 0.1, 0.2, i === 0 ? glow(c, 2.2) : paint(c, 0.3, 0, { transparent: true, opacity: 0.55 }), 0, 0.5 + i * 0.21, 0, 'y', 16));
  // chip conveyor and bin at the back
  rod(g, [W / 2 - 0.6, 0.6, -D / 2 - 0.2], [W / 2 - 0.6, 2.4, -D / 2 - 1.4], 0.25, paint(0x4c565c, 0.5, 0.4));
  box(g, 1.1, 0.9, 1.0, paint(0x2f6f8f, 0.45, 0.3), W / 2 - 0.6, 0, -D / 2 - 1.8, 0.05);
  blob(g, W + 2.4, D + 2.6, 0, 0, 0.55);
  return {
    update(t: number) {
      // a roughing pass: the spindle steps down, the table feeds the part back and forth under it, then retracts
      const c = cycle(t, 9, phase);
      const cut = c > 0.12 && c < 0.82;
      const down = c < 0.12 ? ease(c / 0.12) : c < 0.82 ? 1 : 1 - ease((c - 0.82) / 0.18);
      head.position.y = 3.63 - 0.42 * down;
      table.position.x = cut ? Math.sin(((c - 0.12) / 0.7) * Math.PI * 4) * 0.55 : 0;
      table.position.z = 0.55 + (cut ? ((c - 0.12) / 0.7 - 0.5) * 0.3 : 0);
      tool.rotation.y = t * 40;
      spark.visible = cut;
      spark.scale.setScalar(0.7 + 0.3 * Math.sin(t * 37));
      work.scale.y = 1;
      scr.update(t);
    },
  };
}

/** a bridge coordinate-measuring machine on a granite table; the probe touches points on a part */
function cmm(p: O3, x: number, z: number) {
  const g = group(p, x, 0, z);
  const stand = paint(0x3a4247, 0.5, 0.4);
  box(g, 5.4, 0.85, 3.9, stand, 0, 0, 0, 0.06);
  box(g, 5.6, 0.6, 4.1, new THREE.MeshStandardMaterial({ map: speckle('#3b3f43', 0.18, 2, 2, 11), roughness: 0.32, metalness: 0.05 }), 0, 0.85, 0, 0.03);
  const part = group(g, 0.4, 1.45, 0.2);
  box(part, 1.4, 0.5, 1.0, metal(0xd7dde1, 0.22), 0, 0, 0, 0.04);
  cyl(part, 0.32, 0.5, metal(0xe6eaec, 0.18), 0.3, 0.5, 0, 'y', 32);
  // the bridge rides along z on the table's guideway; the carriage along x; the ram along y
  const alu = paint(0xeef1f2, 0.3, 0.15);
  const bridge = group(g, 0, 1.45, 0);
  box(bridge, 0.45, 2.75, 0.7, alu, -2.45, 0, 0, 0.06);
  box(bridge, 0.32, 2.75, 0.45, alu, 2.45, 0, 0, 0.06);
  box(bridge, 5.3, 0.5, 0.72, alu, 0, 2.75, 0, 0.08);
  box(bridge, 5.0, 0.04, 0.02, glow(0x5fc9c0, 1.2), 0, 2.98, 0.37);
  const carriage = group(bridge, 0, 2.6, 0.55);
  box(carriage, 0.8, 0.95, 0.5, paint(0xdfe4e6, 0.3, 0.15), 0, 0, 0, 0.06);
  const ram = group(carriage, 0, 0, 0.05);
  box(ram, 0.26, 2.3, 0.26, metal(0xc7cdd1, 0.25), 0, -1.6, 0);
  cyl(ram, 0.14, 0.24, paint(0x2a3034, 0.4, 0.3), 0, -1.84, 0, 'y', 20);
  rod(ram, [0, -1.84, 0], [0, -2.3, 0], 0.025, metal(0xd8dde0, 0.2));
  sphere(ram, 0.06, paint(0xd8344a, 0.15, 0.1, { emissive: 0x5a0d16 }), 0, -2.32, 0);
  // the measuring station's screen: points measured against tolerance
  const mon = group(g, -3.3, 0, 1.4);
  rod(mon, [0, 0, 0], [0, 2.2, 0], 0.05, stand);
  const scr = screen(256, 160, (c, t) => {
    c.fillStyle = '#0b141a';
    c.fillRect(0, 0, 256, 160);
    c.strokeStyle = 'rgba(159,179,189,0.4)';
    c.strokeRect(14, 14, 228, 132);
    c.beginPath();
    c.moveTo(14, 80);
    c.lineTo(242, 80);
    c.stroke();
    const n = Math.floor(cycle(t, 10) * 10) + 1;
    for (let i = 0; i < 10; i++) {
      const dev = Math.sin(i * 2.3) * 22;
      c.fillStyle = i < n ? (Math.abs(dev) > 18 ? '#f0b429' : '#3fd18a') : 'rgba(159,179,189,0.25)';
      c.fillRect(22 + i * 22, 80 - Math.max(0, dev), 14, Math.abs(dev) + 2);
    }
  });
  const sg = group(mon, 0, 2.2, 0);
  sg.rotation.y = 0.6;
  box(sg, 1.3, 0.85, 0.1, paint(0x2a3034, 0.4, 0.3), 0, 0, 0, 0.03);
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.72), scr.mat);
  sm.position.set(0, 0.425, 0.06);
  sg.add(sm);
  blob(g, 7.5, 6, 0, 0, 0.5);
  // touch points on the part (local to the part): approach from above, touch, lift
  const pts: [number, number, number][] = [[-0.5, 0.5, 0.3], [0.1, 0.5, -0.3], [0.3, 1.0, 0.0], [0.62, 0.75, 0.0], [-0.72, 0.25, 0.0], [0.0, 0.25, 0.52]];
  return {
    update(t: number) {
      const c = cycle(t, 10) * pts.length;
      const i = Math.floor(c);
      const f = c - i;
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const mv = ease(clamp01((f - 0.35) / 0.65));
      const px = 0.4 + a[0] + (b[0] - a[0]) * mv;
      const pz = 0.2 + a[2] + (b[2] - a[2]) * mv;
      const touch = 1 - Math.min(1, Math.abs(f - 0.15) / 0.15);
      const lift = 0.6 * Math.sin(Math.PI * mv);
      const py = 1.45 + a[1] + (b[1] - a[1]) * mv + lift + 0.12 * (1 - touch);
      bridge.position.z = pz - 0.6;
      carriage.position.x = px;
      ram.position.y = py - 1.45 - 2.6 + 2.32;
      scr.update(t);
    },
  };
}

/** the four work areas' centres along x (a compact shop floor: 13 m bays) */
export const ZX = [-19.5, -6.5, 6.5, 19.5];

export function buildMachining(): CgiScene {
  const root = group(null);
  const zones = [0, 1, 2, 3].map(() => group(root));
  const floorM = floorMaterial();
  // --- machining: two vertical machining centres
  const z0 = zones[0];
  pad(z0, 12.6, 15.6, ZX[0], 0.8, floorM);
  const m1 = vmc(z0, ZX[0] - 3.25, -2.4, 0);
  const m2 = vmc(z0, ZX[0] + 3.05, -2.4, 4.2);
  // --- assembly: the robot cell; its infeed tray of machined parts; guard fence behind; the line in front
  const z1 = zones[1];
  pad(z1, 12.6, 15.6, ZX[1], 0.8, floorM);
  const tray = group(z1, ZX[1] - 4.3, 0, 1.4);
  box(tray, 2.0, 1.1, 1.6, paint(0x4c565c, 0.5, 0.4), 0, 0, 0, 0.05);
  box(tray, 1.9, 0.12, 1.5, paint(0x2f6f8f, 0.45, 0.3), 0, 1.1, 0, 0.03);
  const trayParts: O3[] = [];
  for (let i = 0; i < 4; i++) {
    const pm = partMesh(tray);
    pm.position.set(-0.45 + (i % 2) * 0.9, 1.22, -0.37 + Math.floor(i / 2) * 0.74);
    trayParts.push(pm);
  }
  const RX = ZX[1] - 0.2;
  const RZ = 2.4;
  const rb = robot(z1, RX, RZ);
  const fenceM = paint(C.safety, 0.45, 0.2);
  const mesh = new THREE.MeshStandardMaterial({ color: 0x2a3034, roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 4; i++) {
    const fx = ZX[1] - 5.4 + i * 3.6;
    rod(z1, [fx, 0, -2.8], [fx, 2.6, -2.8], 0.07, fenceM);
    if (i < 3) {
      const m = box(z1, 3.5, 2.3, 0.03, mesh, fx + 1.8, 0.2, -2.8);
      m.castShadow = false;
      rod(z1, [fx, 2.55, -2.8], [fx + 3.6, 2.55, -2.8], 0.05, fenceM);
    }
  }
  const carried = partMesh(rb.carry);
  carried.rotation.x = -Math.PI / 2;
  carried.position.set(0, 0, PART.h / 2);
  // --- the line, robot -> quality -> dispatch
  const BELT_END = ZX[3] + 4.6;
  conveyor(zones[1], RX - 1.4, BELT_END, BELT_Z, BELT_TOP); // the line rises with the robot cell
  const beltParts = Array.from({ length: 8 }, () => partMesh(zones[1]));
  // --- quality: a vision arch over the line, a bridge CMM behind it
  const z2 = zones[2];
  pad(z2, 12.6, 15.6, ZX[2], 0.8, floorM);
  const AX = ZX[2] + 0.6;
  const arch = group(z2, AX, 0, BELT_Z);
  const archM = paint(C.white, 0.34, 0.1);
  for (const s of [-1, 1]) box(arch, 0.35, 3.4, 0.35, archM, 0, 0, s * 1.35, 0.05);
  box(arch, 0.5, 0.45, 3.1, archM, 0, 3.4, 0, 0.06);
  box(arch, 0.36, 0.3, 0.5, paint(0x22272a, 0.3, 0.4), 0, 3.12, 0, 0.04);
  cyl(arch, 0.11, 0.08, glass(0x7fb3c8, 0.85), 0, 3.05, 0, 'y', 20);
  const scanBar = box(arch, 0.12, 0.06, 2.4, glow(0x7ef0c8, 2.6), 0, 3.05, 0);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.45), new THREE.MeshBasicMaterial({ color: 0x7ef0c8, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.rotation.y = Math.PI / 2;
  beam.position.set(0, 2.3, 0);
  arch.add(beam);
  const q = cmm(z2, ZX[2] + 0.8, -2.4);
  // --- dispatch: pallets of finished cartons, a forklift lane
  const z3 = zones[3];
  pad(z3, 12.6, 15.6, ZX[3], 0.8, floorM);
  const lane = paint(C.safety, 0.5, 0);
  for (const zz of [-5.0, -2.0]) box(z3, 11.4, 0.02, 0.12, lane, ZX[3], 0, zz);
  for (let i = 0; i < 2; i++) {
    const pg = group(z3, ZX[3] - 4.4 + i * 2.1, 0, 2.2);
    pallet(pg);
    load(pg, 3 - i);
  }
  const end = group(z3, BELT_END + 0.9, 0, BELT_Z);
  box(end, 1.6, 1.25, 2.0, paint(0x4c565c, 0.45, 0.4), 0, 0, 0, 0.05); // packing table at the line's end
  const fl = forklift(z3, C.safety);
  const moving = group(fl.car, 0.72, 0.06, 0);
  pallet(moving);
  load(moving, 2);
  const FX0 = ZX[3] - 5.0;
  const FX1 = ZX[3] + 2.4;
  const placed = group(z3, FX1 + 1.86, 0, -3.5);
  pallet(placed);
  load(placed, 2);

  zones.forEach((z: O3) => (z.userData.h = 7));
  const T = 6.4; // the robot's pick-and-place cycle
  const V = 1.25; // line speed
  const PICK = 0.42; // when in its cycle the robot releases a part on the line
  const pickAt: [number, number, number] = [ZX[1] - 4.3 + 0.45, 1.22 + PART.h / 2, 1.4 - 0.37];
  const placeAt: [number, number, number] = [RX, BELT_TOP + PART.h / 2 + 0.02, BELT_Z];
  const cyl3 = (pt: [number, number, number]) => ({ a: Math.atan2(pt[0] - RX, pt[2] - RZ), r: Math.hypot(pt[0] - RX, pt[2] - RZ), y: pt[1] });
  const P0 = cyl3(pickAt);
  const P1 = cyl3(placeAt);
  const tipAt = (a: number, r: number, y: number): [number, number, number] => [RX + Math.sin(a) * r, y, RZ + Math.cos(a) * r];
  return {
    root,
    zones,
    anchors: [[ZX[0], 0, -2.4], [RX, 0, RZ], [ZX[2] + 0.8, 0, -2.4], [ZX[3], 0, -3]],
    labelH: [9.5, 9.5, 9.5, 9.5],
    update(t: number) {
      m1.update(t);
      m2.update(t);
      q.update(t);
      // robot: above the tray, down, grip, up, swing to the line, down, release, up, back
      const c = cycle(t, T);
      const seg = (a: number, b: number) => ease(clamp01((c - a) / (b - a)));
      const down1 = seg(0.04, 0.14), up1 = seg(0.2, 0.28), swing = seg(0.26, 0.38), down2 = seg(0.36, 0.42), up2 = seg(0.48, 0.56), back = seg(0.56, 0.86);
      let A = P0.a, Rr = P0.r;
      let Y = P0.y + 1.2 * (1 - down1) + 1.2 * up1;
      if (c >= 0.26) {
        A = P0.a + (P1.a - P0.a) * swing;
        Rr = P0.r + (P1.r - P0.r) * swing;
        Y = P0.y + 1.2 + (P1.y - P0.y) * swing - 1.2 * down2 + 1.2 * up2;
      }
      if (c >= 0.56) {
        A = P1.a + (P0.a - P1.a) * back;
        Rr = P1.r + (P0.r - P1.r) * back;
        Y = P1.y + 1.2 + (P0.y - P1.y) * back;
      }
      rb.reach(tipAt(A, Rr, Y), c < 0.16 ? 1 - seg(0.14, 0.17) : c < 0.42 ? 0 : seg(0.42, 0.46));
      rb.carry.children[0].visible = c >= 0.16 && c < 0.43;
      trayParts[1].visible = !(c >= 0.15 && c < 0.9);
      // parts on the line: one released every cycle, moving at line speed
      beltParts.forEach((bp: O3, k: number) => {
        const age = c - PICK + k;
        const x = placeAt[0] + age * T * V;
        bp.visible = age >= 0 && x < BELT_END - 0.5;
        bp.position.set(x, BELT_TOP, BELT_Z);
      });
      // the vision scan lights as a part passes under the arch
      const near = beltParts.some((bp: O3) => bp.visible && Math.abs(bp.position.x - AX) < 1.0);
      scanBar.material = near ? glow(0x7ef0c8, 3.2) : glow(0x7ef0c8, 1.2);
      beam.visible = near;
      // forklift: carry a pallet to the dispatch lane, set it down, reverse, collect the next
      const f = cycle(t, 14);
      const drive = ease(clamp01(f / 0.36));
      const ret = ease(clamp01((f - 0.52) / 0.36));
      fl.g.position.set(FX0 + (FX1 - FX0) * (drive - ret), 0, -3.5);
      const lift = f < 0.36 ? 0.35 : f < 0.46 ? 0.35 * (1 - (f - 0.36) / 0.1) : f > 0.9 ? 0.35 * ((f - 0.9) / 0.1) : 0;
      fl.car.position.y = 0.12 + lift;
      moving.visible = f < 0.44 || f > 0.9;
      placed.visible = f >= 0.44 && f < 0.97;
    },
  };
}

/** a sealed industrial floor (epoxy over concrete): a fine speckle, satin finish */
export function floorMaterial(hex = '#353d43') {
  return new THREE.MeshStandardMaterial({ map: speckle(hex, 0.1, 3, 3, 5), roughness: 0.62, metalness: 0.05 });
}
