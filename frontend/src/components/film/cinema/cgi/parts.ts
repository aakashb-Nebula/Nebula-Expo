/**
 * Reusable technical models shared by the industry scenes: a belt conveyor, a pallet with a stretch-wrapped load, a
 * counterbalance forklift, a six-axis industrial robot (solved with inverse kinematics so the gripper lands exactly
 * on the work), a rigid truck. Proportions follow the real equipment; colours are the neutral NEBULA palette with
 * standard safety colours where the real equipment carries them.
 */
import { THREE, type O3, type XYZ, box, cyl, rod, group, paint, metal, rubber, glass, glow, wheel, lathe, blob, sphere, torus, accentPaint } from './kit';

export const C = {
  white: 0xe7ebee,
  shell: 0xf1f3f4,
  graphite: 0x2a3034,
  steel: 0x5b646b,
  alu: 0xb9c1c7,
  kraft: 0xc39a6b,
  wood: 0xb48a5a,
  safety: 0xf0b429,
  orange: 0xe8742a,
  rackBlue: 0x1f5c9e,
};

// ---------------------------------------------------------------- belt conveyor along x
export function conveyor(p: O3, x0: number, x1: number, z: number, top: number, w = 1.6) {
  const g = group(p);
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  box(g, len, 0.09, w, rubber(), cx, top - 0.09, z);
  const alu = metal(C.alu, 0.3);
  for (const s of [-1, 1]) {
    box(g, len, 0.34, 0.12, alu, cx, top - 0.36, z + s * (w / 2 + 0.06), 0.03);
    rod(g, [x0, top + 0.22, z + s * (w / 2 + 0.02)], [x1, top + 0.22, z + s * (w / 2 + 0.02)], 0.035, metal(0xd5dbdf, 0.25), 8);
  }
  for (const x of [x0, x1]) cyl(g, 0.2, w, metal(0x8e979d, 0.3), x, top - 0.18, z, 'z', 20);
  for (let x = x0 + 0.6; x <= x1 - 0.4; x += 3.2) {
    for (const s of [-1, 1]) box(g, 0.12, top - 0.38, 0.12, alu, x, 0, z + s * (w / 2 - 0.05));
    box(g, 0.1, 0.08, w, alu, x, 0.35, z);
    for (const s of [-1, 1]) cyl(g, 0.11, 0.06, metal(C.graphite, 0.5), x, 0, z + s * (w / 2 - 0.05), 'y', 12);
  }
  // drive unit at the head end
  cyl(g, 0.28, 0.6, paint(C.graphite, 0.4, 0.3), x1 - 0.4, top - 0.55, z + w / 2 + 0.45, 'z', 20);
  box(g, 0.5, 0.4, 0.4, paint(C.graphite, 0.4, 0.3), x1 - 0.4, top - 0.75, z + w / 2 + 0.95, 0.04);
  blob(g, len + 1, w + 1.4, cx, z, 0.35);
  return g;
}

// ---------------------------------------------------------------- pallet (block pallet, 1.6 × 1.2 here)
export function pallet(p: O3, x = 0, y = 0, z = 0, ry = 0) {
  const g = group(p, x, y, z, ry);
  const wd = paint(C.wood, 0.82, 0);
  const dark = paint(0x9a7448, 0.85, 0);
  for (let i = 0; i < 3; i++) box(g, 1.6, 0.04, 0.14, dark, 0, 0, -0.5 + i * 0.5);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) box(g, 0.16, 0.12, 0.14, wd, -0.72 + i * 0.72, 0.04, -0.5 + j * 0.5);
  for (let i = 0; i < 3; i++) box(g, 1.6, 0.03, 0.14, dark, 0, 0.16, -0.5 + i * 0.5);
  for (let i = 0; i < 7; i++) box(g, 0.17, 0.035, 1.2, wd, -0.71 + i * 0.237, 0.19, 0);
  return g;
}

/** cartons on a pallet, stretch-wrapped (layers × 2 × 2) */
export function load(p: O3, layers = 3, hex = C.kraft, x = 0, y = 0.225, z = 0) {
  const g = group(p, x, y, z);
  const k = paint(hex, 0.86, 0);
  const tape = paint(0xd9c3a0, 0.5, 0);
  for (let l = 0; l < layers; l++)
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        box(g, 0.76, 0.5, 0.56, k, -0.39 + i * 0.78, l * 0.51, -0.29 + j * 0.58, 0.02);
        box(g, 0.77, 0.012, 0.12, tape, -0.39 + i * 0.78, l * 0.51 + 0.5, -0.29 + j * 0.58);
      }
  const wrap = box(g, 1.62, layers * 0.51 - 0.06, 1.2, glass(0xe8f2f6, 0.16), 0, 0.03, 0);
  wrap.castShadow = false;
  return g;
}

// ---------------------------------------------------------------- counterbalance forklift (forks along +x)
export function forklift(p: O3, body = C.safety) {
  const g = group(p);
  const paintB = paint(body, 0.38, 0.15);
  const dark = paint(C.graphite, 0.5, 0.35);
  // chassis and counterweight
  box(g, 2.3, 0.75, 1.3, paintB, -0.15, 0.32, 0, 0.12);
  box(g, 0.75, 1.0, 1.32, paint(0x30363a, 0.45, 0.4), -1.15, 0.32, 0, 0.22);
  box(g, 1.3, 0.12, 1.2, dark, 0.05, 1.07, 0, 0.04); // floor plate
  // seat and steering
  box(g, 0.55, 0.12, 0.55, paint(0x1d2124, 0.7, 0), -0.45, 1.19, 0, 0.05);
  box(g, 0.12, 0.6, 0.55, paint(0x1d2124, 0.7, 0), -0.72, 1.25, 0, 0.05);
  rod(g, [0.35, 1.1, 0], [0.15, 1.75, 0], 0.035, dark);
  torus(g, 0.2, 0.025, dark, 0.14, 1.78, 0, 'y');
  // overhead guard: four posts and a slatted roof
  const pipe = paint(C.graphite, 0.45, 0.45);
  for (const [x, z] of [[0.45, 0.6], [0.45, -0.6], [-0.95, 0.6], [-0.95, -0.6]] as [number, number][]) rod(g, [x, 1.07, z], [x + (x > 0 ? -0.05 : 0), 2.55, z], 0.05, pipe);
  box(g, 1.55, 0.06, 1.3, pipe, -0.27, 2.55, 0, 0.02);
  for (let i = 0; i < 5; i++) box(g, 1.5, 0.05, 0.06, pipe, -0.27, 2.61, -0.5 + i * 0.25);
  cyl(g, 0.07, 0.08, glow(0xffa53a, 1.6), -0.9, 2.63, 0.45);
  // wheels: drive wheels at the front, steer wheels under the counterweight
  for (const s of [-1, 1]) {
    wheel(g, 0.38, 0.32, 0.55, 0.38, s * 0.66, 0x2e3438).rotation.y = Math.PI / 2;
    wheel(g, 0.3, 0.26, -1.05, 0.3, s * 0.6, 0x2e3438).rotation.y = Math.PI / 2;
  }
  // mast: two channels with cross ties, a tilt cylinder each side
  const mast = group(g, 1.0, 0, 0);
  const mm = metal(0x3a4247, 0.42);
  for (const s of [-1, 1]) {
    box(mast, 0.1, 2.9, 0.12, mm, 0, 0.2, s * 0.42);
    box(mast, 0.1, 2.7, 0.08, mm, 0.08, 0.4, s * 0.34);
    rod(g, [0.45, 1.0, s * 0.5], [0.95, 1.6, s * 0.46], 0.05, metal(0xb8c0c6, 0.25));
  }
  for (const y of [0.35, 1.6, 3.0]) box(mast, 0.1, 0.1, 0.95, mm, 0, y, 0);
  cyl(mast, 0.07, 2.4, metal(0xc8ced2, 0.2), -0.02, 0.5, 0);
  // carriage + forks (move with .position.y)
  const car = group(mast, 0.14, 0.12, 0);
  box(car, 0.08, 0.75, 1.0, mm, 0, 0, 0);
  for (let i = 0; i < 4; i++) rod(car, [0.02, 0.75, -0.45 + i * 0.3], [0.02, 1.25, -0.45 + i * 0.3], 0.025, mm);
  for (const s of [-1, 1]) {
    box(car, 0.12, 0.65, 0.12, mm, 0.06, 0, s * 0.3);
    box(car, 1.3, 0.06, 0.12, mm, 0.7, 0, s * 0.3);
  }
  blob(g, 3.6, 1.8, 0, 0, 0.45);
  return { g, car };
}

// ---------------------------------------------------------------- six-axis industrial robot with a parallel gripper
const L1 = 2.6;
const L2 = 2.5;
const TOOL = 1.05; // wrist centre → gripper tip
const BASE_H = 1.3; // floor → turret
const SH = 0.75; // turret → shoulder axis
const A1 = 0.35; // shoulder forward offset

export interface Robot {
  g: O3;
  carry: O3; // parent for a carried part (at the gripper tip)
  /** place the gripper tip at a world point, tool pointing down; `open` 0..1 */
  reach(tip: XYZ, open: number): void;
}

export function robot(p: O3, x: number, z: number): Robot {
  const g = group(p, x, 0, z);
  const shell = paint(C.shell, 0.32, 0.1);
  const joint = paint(C.graphite, 0.42, 0.35);
  const acc = accentPaint();
  box(g, 1.8, 0.8, 1.8, paint(0x3a4146, 0.55, 0.4), 0, 0, 0, 0.06); // pedestal
  for (const [a, b] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) cyl(g, 0.07, 0.05, metal(0xb0b8bd), a, 0.8, b, 'y', 12);
  lathe(g, [[0.001, 0], [0.86, 0], [0.86, 0.32], [0.72, 0.5], [0.001, 0.5]], shell, 0, 0.8, 0, 48);
  const turret = group(g, 0, BASE_H, 0);
  box(turret, 1.25, 0.82, 1.15, shell, 0, 0, 0, 0.2);
  cyl(turret, 0.33, 0.45, joint, 0.72, SH, A1, 'x', 28);
  cyl(turret, 0.36, 0.06, acc, 0.96, SH, A1, 'x', 28);
  const sh = group(turret, 0, SH, A1);
  cyl(sh, 0.5, 1.02, shell, 0, 0, 0, 'x', 32);
  box(sh, 0.62, L1, 0.66, shell, 0, 0.05, 0, 0.2);
  box(sh, 0.66, L1 * 0.62, 0.05, joint, 0, 0.5, 0.33, 0.02);
  const el = group(sh, 0, L1, 0);
  cyl(el, 0.42, 0.9, shell, 0, 0, 0, 'x', 32);
  box(el, 0.62, 0.6, 0.95, joint, 0, -0.3, -0.75, 0.12); // J4 motor pack behind the elbow
  cyl(el, 0.27, L2 - 0.35, shell, 0, 0, (L2 - 0.35) / 2 + 0.15, 'z', 28, 0.22);
  const wr = group(el, 0, 0, L2);
  cyl(wr, 0.25, 0.52, joint, 0, 0, 0, 'x', 24);
  cyl(wr, 0.2, 0.3, shell, 0, 0, 0.2, 'z', 24);
  cyl(wr, 0.17, 0.08, metal(0xc7cdd1, 0.22), 0, 0, 0.39, 'z', 24);
  box(wr, 0.58, 0.26, 0.24, joint, 0, -0.13, 0.54, 0.04);
  const fingers = [-1, 1].map((s) => {
    const f = box(wr, 0.08, 0.14, 0.42, metal(0xb9c1c7, 0.3), s * 0.2, -0.07, 0.86);
    return f;
  });
  const carry = group(wr, 0, 0, TOOL);
  // the cable dress along the arm
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.38, 0.3, -0.2), new THREE.Vector3(0.42, L1 * 0.5, -0.35), new THREE.Vector3(0.36, L1 - 0.2, -0.3)]);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.06, 8), paint(0x1a1d20, 0.6, 0));
  cable.castShadow = true;
  sh.add(cable);
  blob(g, 3.2, 3.2, 0, 0, 0.5);

  const base = new THREE.Vector3(x, 0, z);
  return {
    g,
    carry,
    reach(tip: XYZ, open: number) {
      const wx = tip[0];
      const wy = tip[1] + TOOL;
      const wz = tip[2];
      const yaw = Math.atan2(wx - base.x, wz - base.z);
      turret.rotation.y = yaw;
      carry.rotation.z = yaw; // a carried part keeps its heading as the turret swings
      const sx = base.x + Math.sin(yaw) * A1;
      const sz = base.z + Math.cos(yaw) * A1;
      const r = Math.hypot(wx - sx, wz - sz);
      const h = wy - (BASE_H + SH);
      const D = Math.min(Math.hypot(r, h), L1 + L2 - 0.02);
      const phi = Math.atan2(h, r);
      const psi = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
      const up = phi + psi; // upper-arm elevation (elbow up)
      const alpha = Math.PI / 2 - up;
      const ef = L1 * Math.cos(up);
      const eu = L1 * Math.sin(up);
      const gamma = Math.atan2(h - eu, r - ef);
      const beta = -alpha - gamma;
      sh.rotation.x = alpha;
      el.rotation.x = beta;
      wr.rotation.x = Math.PI / 2 + gamma;
      const w = 0.12 + 0.12 * open;
      fingers[0].position.x = -w;
      fingers[1].position.x = w;
    },
  };
}

// ---------------------------------------------------------------- a rigid truck (cab at +x), box or flat body
export function truck(p: O3, x: number, z: number, ry = 0, bodyHex = C.white, cabHex = C.white, flat = false) {
  const g = group(p, x, 0, z, ry);
  const cabM = paint(cabHex, 0.3, 0.2);
  const dark = paint(C.graphite, 0.5, 0.3);
  box(g, 7.6, 0.35, 1.1, dark, -0.6, 0.75, 0); // chassis rails
  // cab: forward-control, raked windscreen
  const cab = group(g, 2.85, 0.85, 0);
  box(cab, 1.75, 2.1, 2.3, cabM, 0, 0, 0, 0.18);
  box(cab, 0.06, 0.9, 2.0, glass(0x9fbfd0, 0.55), 0.9, 1.05, 0);
  box(cab, 0.5, 0.42, 2.32, dark, 0.62, 0.12, 0, 0.05); // bumper + grille band
  for (const s of [-1, 1]) {
    box(cab, 0.06, 0.12, 0.3, glow(0xfff4d6, 1.2), 0.9, 0.42, s * 0.85);
    rod(cab, [0.75, 1.75, s * 1.15], [0.95, 1.6, s * 1.35], 0.03, dark);
    box(cab, 0.06, 0.32, 0.14, dark, 0.95, 1.38, s * 1.35, 0.02);
    box(cab, 0.9, 0.85, 0.04, glass(0x9fbfd0, 0.5), 0.15, 1.05, s * 1.16);
  }
  if (flat) {
    box(g, 6.0, 0.18, 2.4, paint(0x8f979c, 0.6, 0.4), -1.25, 1.1, 0);
    for (const s of [-1, 1]) box(g, 6.0, 0.4, 0.06, paint(bodyHex, 0.4, 0.2), -1.25, 1.28, s * 1.18);
  } else {
    box(g, 6.0, 2.6, 2.45, paint(bodyHex, 0.34, 0.15), -1.25, 1.12, 0, 0.06);
    for (let i = 0; i < 9; i++) box(g, 0.04, 2.5, 2.49, paint(0xd2d8dc, 0.4, 0.3), -4.1 + i * 0.72, 1.17, 0);
  }
  for (const wx of [2.6, -2.4, -3.4]) for (const s of [-1, 1]) {
    const wh = wheel(g, 0.55, 0.42, wx, 0.55, s * 0.98, 0xc9cfd3);
    wh.rotation.y = Math.PI / 2;
  }
  blob(g, 9, 3.4, -0.6, 0, 0.5);
  return g;
}

export { sphere };
