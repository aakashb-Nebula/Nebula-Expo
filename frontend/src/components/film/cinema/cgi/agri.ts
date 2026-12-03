/**
 * Agriculture / agro-processing: Fields · Harvest · Storage · To market.
 * From the sector's own records (grower records, field and crop practice, procurement lots, weighbridge slips,
 * grading sheets, processing logs):
 *   Fields     a growing crop in rows; a linear-move irrigation system travels the field; field sensor posts.
 *   Harvest    a combine harvester cuts its swath (standing crop ahead, stubble behind); its auger unloads into a
 *              grain cart that a tractor drives alongside.
 *   Storage    corrugated steel grain bins with conical roofs, a bucket elevator and its spouts, a catwalk.
 *   To market  the weighbridge with a loaded truck and the weighing cabin; the grading and bagging shed.
 */
import { THREE, type O3, box, cyl, rod, beam, group, paint, metal, glass, glow, blob, pad, screen, many, mx, lathe, torus, wheel, cycle, ease, clamp01, accentGlow, accentPaint, galv, furrows, speckle, rubber, rng } from './kit';
import { C, truck } from './parts';
import { ZX } from './machining';
import type { CgiScene } from './engine';

const BODY = 0xe8ece9; // combine / tractor body: neutral white (no manufacturer livery)
const CROP_RIPE = 0xd7b25c;
const CROP_YOUNG = 0x6f9a48;

/** one cereal plant: stem, leaves, ear — as one geometry */
function plantGeo(h: number, ear: boolean) {
  const parts: O3[] = [];
  const stem = new THREE.CylinderGeometry(0.012, 0.018, h, 5).translate(0, h / 2, 0);
  parts.push(stem);
  for (let i = 0; i < 3; i++) {
    const leaf = new THREE.ConeGeometry(0.03, h * 0.55, 4).translate(0, h * 0.27, 0);
    leaf.rotateZ(0.45 + i * 0.12);
    leaf.rotateY((i * Math.PI * 2) / 3);
    parts.push(leaf);
  }
  if (ear) parts.push(new THREE.CylinderGeometry(0.035, 0.03, 0.22, 6).translate(0, h + 0.08, 0));
  return mergeAll(parts);
}

function mergeAll(geos: O3[]) {
  // small local merge (non-indexed) so mixed primitives combine
  const g = geos.map((x: O3) => (x.index ? x.toNonIndexed() : x));
  const count = g.reduce((n: number, x: O3) => n + x.attributes.position.count, 0);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  g.forEach((x: O3) => {
    pos.set(x.attributes.position.array, o * 3);
    nor.set(x.attributes.normal.array, o * 3);
    o += x.attributes.position.count;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/** a field of plants in rows: returns the instanced mesh and each plant's base position */
function cropField(p: O3, x0: number, x1: number, z0: number, z1: number, row: number, step: number, geo: O3, mat: O3, seed: number) {
  const r = rng(seed);
  const pts: [number, number, number, number][] = [];
  for (let x = x0; x <= x1; x += row) for (let z = z0; z <= z1; z += step) pts.push([x + (r() - 0.5) * 0.08, z + (r() - 0.5) * 0.1, r() * Math.PI * 2, 0.85 + r() * 0.3]);
  const mats = pts.map(([x, z, ry, s]) => mx(x, 0, z, ry, s));
  const im = many(p, geo, mat, mats, true);
  return { im, pts };
}

/** a linear-move irrigation system spanning z, travelling along x */
function linearMove(p: O3, z0: number, z1: number) {
  const g = group(p);
  const steel = metal(0xbfc7cc, 0.3);
  const H = 3.4;
  const towers = [z0, (z0 + z1) / 2, z1];
  rod(g, [0, H, z0], [0, H, z1], 0.1, steel, 12);
  towers.forEach((z) => {
    for (const s of [-1, 1]) rod(g, [0, H, z], [s * 1.0, 0.55, z], 0.05, steel, 8);
    box(g, 2.2, 0.12, 0.12, steel, 0, 0.5, z);
    box(g, 0.35, 0.3, 0.3, paint(0x3a4247, 0.5, 0.4), 0, 0.62, z, 0.03);
    for (const s of [-1, 1]) {
      const w = wheel(g, 0.5, 0.3, s * 1.0, 0.5, z, 0x9aa3a8);
      w.rotation.y = Math.PI / 2;
    }
  });
  // underslung trusses and the drops with their sprinkler heads
  for (let k = 0; k < 2; k++) {
    const a = towers[k], b = towers[k + 1];
    const n = 8;
    for (let i = 0; i < n; i++) {
      const za = a + ((b - a) * i) / n, zb = a + ((b - a) * (i + 1)) / n;
      const sag = 0.75 * Math.sin((Math.PI * (i + 0.5)) / n);
      rod(g, [0, H, za], [0, H - sag, (za + zb) / 2], 0.022, steel, 6);
      rod(g, [0, H - sag, (za + zb) / 2], [0, H, zb], 0.022, steel, 6);
    }
    rod(g, [0, H - 0.05, a], [0, H - 0.75, (a + b) / 2], 0.02, steel, 6);
    rod(g, [0, H - 0.75, (a + b) / 2], [0, H - 0.05, b], 0.02, steel, 6);
  }
  const drops: [number, number][] = [];
  for (let z = z0 + 0.6; z < z1; z += 0.9) drops.push([0, z]);
  drops.forEach(([, z]) => {
    rod(g, [0, H, z], [0, 1.25, z], 0.012, paint(0x2a3034, 0.6), 4);
    cyl(g, 0.08, 0.04, paint(0x3f6fb0, 0.4), 0, 1.2, z, 'y', 12);
  });
  const spray = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
  const cone = new THREE.ConeGeometry(0.42, 0.75, 16, 1, true).translate(0, 0.82, 0);
  const sprays = many(g, cone, spray, drops.map(([, z]) => mx(0, 0, z)), false);
  // end cart with the control panel
  const cart = group(g, 0, 0, z1 + 0.9);
  box(cart, 1.2, 1.3, 0.9, paint(BODY, 0.4, 0.1), 0, 0.5, 0, 0.06);
  box(cart, 0.5, 0.4, 0.05, glow(0x3fd18a, 0.8), 0.2, 1.2, 0.46);
  for (const s of [-1, 1]) {
    const w = wheel(cart, 0.5, 0.3, s * 0.55, 0.5, 0, 0x9aa3a8);
    w.rotation.y = Math.PI / 2;
  }
  return { g, sprays };
}

/** a field sensor post: soil probe, mast, solar panel, radio */
function sensorPost(p: O3, x: number, z: number) {
  const g = group(p, x, 0, z);
  rod(g, [0, 0, 0], [0, 1.6, 0], 0.03, metal(0xb9c1c7, 0.3));
  box(g, 0.22, 0.28, 0.12, paint(0xe7ebee, 0.4, 0.05), 0, 1.0, 0.04, 0.02);
  const pnl = box(g, 0.5, 0.03, 0.35, paint(0x1f3f6a, 0.25, 0.4), 0, 1.62, 0);
  pnl.rotation.x = -0.5;
  const led = cyl(g, 0.025, 0.02, glow(0x3fd18a, 2.5), 0.06, 1.3, 0.11, 'z', 8);
  return led;
}

/** a combine harvester; front (header) toward +z */
function combine(p: O3) {
  const g = group(p);
  const body = paint(BODY, 0.34, 0.12);
  const dark = paint(C.graphite, 0.5, 0.3);
  box(g, 2.9, 2.5, 5.0, body, 0, 1.05, -0.8, 0.22);
  box(g, 2.94, 0.7, 4.6, dark, 0, 1.0, -0.9, 0.08);
  box(g, 2.95, 0.07, 4.4, accentPaint(), 0, 1.78, -0.9);
  // cab
  const cab = group(g, 0, 3.4, 1.0);
  box(cab, 1.9, 0.12, 1.9, body, 0, 1.55, 0, 0.06);
  const glassM = glass(0x9fc3d4, 0.42);
  for (const [w, d, x, z] of [[1.8, 0.04, 0, 0.9], [0.04, 1.8, -0.9, 0], [0.04, 1.8, 0.9, 0]] as [number, number, number, number][]) box(cab, w, 1.5, d, glassM, x, 0.05, z).castShadow = false;
  for (const [x, z] of [[-0.92, 0.92], [0.92, 0.92], [-0.92, -0.92], [0.92, -0.92]] as [number, number][]) box(cab, 0.08, 1.55, 0.08, dark, x, 0.02, z);
  box(cab, 1.7, 0.7, 0.04, dark, 0, 0.05, -0.9);
  cyl(cab, 0.08, 0.12, glow(0xffa53a, 1.8), 0.7, 1.67, -0.7);
  // grain tank (open top, grain visible) with flared extensions
  const tank = group(g, 0, 3.55, -1.6);
  box(tank, 2.7, 1.0, 2.3, body, 0, 0, 0, 0.1);
  for (const s of [-1, 1]) {
    const f = box(tank, 0.06, 0.5, 2.3, body, s * 1.45, 0.95, 0);
    f.rotation.z = s * 0.35;
  }
  box(tank, 2.6, 0.05, 2.2, paint(CROP_RIPE, 0.85, 0), 0, 0.92, 0);
  // unloading auger: out to the left (-x), angled up, spout down
  const aug = group(g, -1.2, 4.3, -2.4);
  aug.rotation.z = 0.12;
  cyl(aug, 0.2, 5.0, dark, -2.5, 0, 0, 'x', 16);
  cyl(aug, 0.18, 0.5, dark, -4.95, -0.3, 0, 'y', 16);
  // feeder house, header with cutter bar, auger, dividers, and the reel
  const feeder = box(g, 1.3, 0.9, 1.8, body, 0, 0.75, 2.2, 0.08);
  feeder.rotation.x = 0.35;
  const hdr = group(g, 0, 0, 3.6);
  box(hdr, 7.0, 0.12, 1.5, dark, 0, 0.25, 0);
  box(hdr, 7.0, 1.0, 0.1, body, 0, 0.3, -0.72, 0.03);
  for (const s of [-1, 1]) {
    box(hdr, 0.1, 0.9, 1.5, body, s * 3.5, 0.3, 0, 0.03);
    const div = cyl(hdr, 0.16, 0.9, dark, s * 3.5, 0.45, 1.1, 'z', 10, 0.0);
    void div;
  }
  box(hdr, 7.0, 0.05, 0.08, metal(0xc8ced2, 0.25), 0, 0.27, 0.78);
  cyl(hdr, 0.28, 6.6, metal(0xbfc7cc, 0.3), 0, 0.62, -0.25, 'x', 20);
  const reel = group(hdr, 0, 1.55, 0.25);
  for (const s of [-1, 0, 1]) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      rod(reel, [s * 3.2, 0, 0], [s * 3.2, Math.cos(a) * 0.75, Math.sin(a) * 0.75], 0.025, dark, 6);
    }
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    rod(reel, [-3.3, Math.cos(a) * 0.75, Math.sin(a) * 0.75], [3.3, Math.cos(a) * 0.75, Math.sin(a) * 0.75], 0.03, paint(0xe0524a, 0.5, 0.1), 8);
  }
  cyl(reel, 0.06, 6.6, dark, 0, 0, 0, 'x', 10);
  for (const s of [-1, 1]) rod(g, [s * 1.6, 2.6, 1.2], [s * 3.2, 1.6, 3.85], 0.06, dark, 8);
  // wheels
  for (const s of [-1, 1]) {
    const f = wheel(g, 0.95, 0.75, s * 1.85, 0.95, 0.6, 0xc9cfd3);
    void f;
    const r = wheel(g, 0.6, 0.45, s * 1.35, 0.6, -2.9, 0xc9cfd3);
    void r;
  }
  rod(g, [1.0, 3.5, -2.8], [1.0, 4.6, -2.8], 0.09, dark, 10);
  for (let i = 0; i < 5; i++) box(g, 0.5, 0.03, 0.2, dark, -1.6, 0.6 + i * 0.5, 1.4);
  blob(g, 7.5, 8.5, 0, 1.0, 0.5);
  return { g, reel };
}

/** a tractor pulling a grain cart; forward along +z */
function tractorCart(p: O3) {
  const g = group(p);
  const body = paint(BODY, 0.34, 0.12);
  const dark = paint(C.graphite, 0.5, 0.3);
  const tr = group(g, 0, 0, 2.2);
  box(tr, 1.0, 1.0, 2.2, body, 0, 0.75, 0.6, 0.12); // hood
  box(tr, 1.05, 0.1, 2.0, accentPaint(), 0, 1.3, 0.6);
  const cab = group(tr, 0, 1.0, -0.9);
  box(cab, 1.5, 0.1, 1.5, body, 0, 1.6, 0, 0.05);
  for (const [w, d, x, z] of [[1.4, 0.04, 0, 0.72], [0.04, 1.4, -0.72, 0], [0.04, 1.4, 0.72, 0]] as [number, number, number, number][]) box(cab, w, 1.55, d, glass(0x9fc3d4, 0.42), x, 0.05, z).castShadow = false;
  for (const [x, z] of [[-0.74, 0.74], [0.74, 0.74], [-0.74, -0.74], [0.74, -0.74]] as [number, number][]) box(cab, 0.07, 1.6, 0.07, dark, x, 0.0, z);
  for (const s of [-1, 1]) {
    wheel(tr, 0.85, 0.55, s * 1.0, 0.85, -0.9, 0xc9cfd3);
    wheel(tr, 0.5, 0.35, s * 0.85, 0.5, 1.3, 0xc9cfd3);
  }
  rod(g, [0, 0.6, 0.6], [0, 0.6, -0.3], 0.06, dark);
  // the cart: a hopper (wide at the top) on a tandem axle
  const cart = group(g, 0, 0, -1.6);
  const hop = () => {
    const s = new THREE.Shape();
    s.moveTo(-0.7, 0);
    s.lineTo(0.7, 0);
    s.lineTo(1.25, 1.6);
    s.lineTo(-1.25, 1.6);
    s.lineTo(-0.7, 0);
    return s;
  };
  const h = group(cart, 0, 0.9, 0);
  const hm = new THREE.Mesh(new THREE.ExtrudeGeometry(hop(), { depth: 3.2, bevelEnabled: false }).translate(0, 0, -1.6), paint(0x3f6f8f, 0.4, 0.3));
  hm.castShadow = hm.receiveShadow = true;
  h.add(hm);
  const fill = box(h, 2.3, 0.05, 3.0, paint(CROP_RIPE, 0.85, 0), 0, 1.0, 0);
  for (const s of [-1, 1]) for (const zz of [-0.6, 0.6]) wheel(cart, 0.6, 0.45, s * 1.15, 0.6, zz, 0xc9cfd3);
  blob(g, 3.6, 7.5, 0, 0.2, 0.45);
  return { g, fill };
}

/** a corrugated steel grain bin */
function silo(p: O3, x: number, z: number, r: number, h: number, ladder: boolean) {
  const g = group(p, x, 0, z);
  const wall = new THREE.MeshStandardMaterial({ color: 0xcfd6da, roughness: 0.32, metalness: 0.85, normalMap: (() => {
    const t = galv(1, 1).normalMap.clone();
    t.rotation = Math.PI / 2;
    t.repeat.set(h * 1.3, 1);
    t.needsUpdate = true;
    return t;
  })(), normalScale: new THREE.Vector2(0.8, 0.8) });
  cyl(g, r + 0.25, 0.3, paint(0x8a9094, 0.85, 0), 0, 0, 0, 'y', 48);
  const w = cyl(g, r, h, wall, 0, 0.3, 0, 'y', 64, r, true);
  void w;
  cyl(g, r - 0.02, h, paint(0x2a3034, 0.9, 0), 0, 0.3, 0, 'y', 48, r - 0.02, true);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    box(g, 0.08, h, 0.08, metal(0xb4bcc1, 0.35), Math.cos(a) * (r + 0.03), 0.3, Math.sin(a) * (r + 0.03));
  }
  const roofH = r * 0.62;
  lathe(g, [[r + 0.12, 0], [0.35, roofH], [0.001, roofH + 0.02]], metal(0xd8dde0, 0.3), 0, 0.3 + h, 0, 64);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    rod(g, [Math.cos(a) * (r + 0.1), 0.32 + h, Math.sin(a) * (r + 0.1)], [Math.cos(a) * 0.36, 0.3 + h + roofH, Math.sin(a) * 0.36], 0.025, metal(0xbfc7cc, 0.3), 4);
  }
  cyl(g, 0.4, 0.5, metal(0xbfc7cc, 0.3), 0, 0.3 + h + roofH - 0.05, 0, 'y', 24);
  if (ladder) {
    const lx = Math.cos(2.2) * (r + 0.35), lz = Math.sin(2.2) * (r + 0.35);
    const m = metal(0xbfc7cc, 0.3);
    for (const d of [-0.22, 0.22]) rod(g, [lx + d * Math.sin(2.2), 0.3, lz - d * Math.cos(2.2)], [lx + d * Math.sin(2.2), 0.3 + h + 0.8, lz - d * Math.cos(2.2)], 0.025, m, 6);
    for (let y = 0.6; y < h + 0.7; y += 0.32) rod(g, [lx + 0.22 * Math.sin(2.2), y, lz - 0.22 * Math.cos(2.2)], [lx - 0.22 * Math.sin(2.2), y, lz + 0.22 * Math.cos(2.2)], 0.015, m, 4);
    for (let y = 2.4; y < h + 0.7; y += 0.8) torus(g, 0.38, 0.015, m, lx + Math.cos(2.2) * 0.3, y, lz + Math.sin(2.2) * 0.3, 'y', Math.PI * 1.2);
  }
  // aeration fan at the base
  const fan = group(g, Math.cos(-0.6) * (r + 0.5), 0, Math.sin(-0.6) * (r + 0.5), 0.6);
  box(fan, 0.7, 0.6, 0.6, paint(0x3a4247, 0.45, 0.4), 0, 0, 0, 0.05);
  cyl(fan, 0.32, 0.25, paint(0x3a4247, 0.45, 0.4), 0, 0.3, 0.42, 'z', 24);
  blob(g, r * 2.8, r * 2.8, 0, 0, 0.5);
  return { top: 0.3 + h + roofH };
}

/** a weighbridge with its cabin and the weight display */
function weighbridge(p: O3, x: number, z: number) {
  const g = group(p, x, 0, z);
  box(g, 8.6, 0.12, 3.4, paint(0x7c858a, 0.8, 0.05), 0, 0, 0, 0.02);
  box(g, 8.2, 0.1, 3.0, metal(0x8e979d, 0.45), 0, 0.12, 0);
  for (let i = 0; i < 10; i++) box(g, 0.05, 0.02, 3.0, paint(0x5f676c, 0.6, 0.3), -3.8 + i * 0.85, 0.22, 0);
  for (const s of [-1, 1]) box(g, 0.9, 0.12, 3.0, paint(0x7c858a, 0.8, 0.05), s * 4.6, 0, 0, 0.02);
  for (const s of [-1, 1]) for (const zz of [-1.6, 1.6]) box(g, 0.12, 0.6, 0.12, paint(C.safety, 0.45, 0.1), s * 4.1, 0, zz);
  const cab = group(g, -3.0, 0, -2.4);
  box(cab, 2.6, 2.5, 2.0, paint(C.white, 0.38, 0.08), 0, 0, 0, 0.08);
  box(cab, 2.8, 0.14, 2.2, paint(C.graphite, 0.5, 0.3), 0, 2.5, 0, 0.04);
  box(cab, 1.6, 0.9, 0.04, glass(0x9fbfd0, 0.5), 0, 1.1, 1.01).castShadow = false;
  const disp = screen(256, 96, (c, t) => {
    c.fillStyle = '#081012';
    c.fillRect(0, 0, 256, 96);
    const settle = clamp01((t - 1.5) / 3);
    const kg = Math.round(24560 + Math.sin(t * 9) * 380 * (1 - settle));
    c.fillStyle = settle >= 1 ? '#3fe08a' : '#f0b429';
    c.font = 'bold 50px monospace';
    c.fillText(kg.toLocaleString('en-IN'), 12, 62);
    c.fillStyle = '#9fb3bd';
    c.font = '16px monospace';
    c.fillText(settle >= 1 ? 'KG  ·  SLIP READY' : 'KG  ·  WEIGHING', 14, 88);
  }, 10);
  const dg = group(cab, 0.9, 1.9, 1.06);
  box(dg, 1.3, 0.5, 0.06, paint(0x22272a, 0.4, 0.3), 0, 0, 0, 0.02);
  const dm = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), disp.mat);
  dm.position.set(0, 0.25, 0.04);
  dg.add(dm);
  return disp;
}

/** a filled sack (woven polypropylene), rounded */
const sackGeo = () => new THREE.CapsuleGeometry(0.2, 0.42, 6, 12).rotateZ(Math.PI / 2).scale(1, 0.75, 1.15);

export function buildAgri(): CgiScene {
  const root = group(null);
  const zones = [0, 1, 2, 3].map(() => group(root));
  const soil = new THREE.MeshStandardMaterial({ color: 0x5a4532, roughness: 0.95, metalness: 0, normalMap: furrows(10, 8), normalScale: new THREE.Vector2(1.2, 1.2) });
  const yard = new THREE.MeshStandardMaterial({ map: speckle('#4a5257', 0.12, 3, 3, 4), roughness: 0.8, metalness: 0.03 });
  pad(zones[0], 12.6, 12, ZX[0], -1, soil);
  pad(zones[1], 12.6, 12, ZX[1], -1, soil);
  pad(zones[2], 12.6, 12, ZX[2], -1, yard);
  pad(zones[3], 12.6, 12, ZX[3], -1, yard);

  // --- fields: a young crop in rows, linear-move irrigation, sensor posts
  const z0 = zones[0];
  const young = cropField(z0, ZX[0] - 5.9, ZX[0] + 5.9, -6.6, 4.6, 0.45, 0.38, plantGeo(0.55, false), paint(CROP_YOUNG, 0.75, 0, { side: THREE.DoubleSide }), 3);
  void young;
  const irr = linearMove(z0, -6.2, 3.6);
  const leds = [[-4.2, 3.9], [0.6, -5.6], [4.6, 2.2]].map(([dx, z]) => sensorPost(z0, ZX[0] + dx, z));

  // --- harvest: a ripe crop; the combine cuts its swath; tractor and cart alongside
  const z1 = zones[1];
  const ripeGeo = plantGeo(0.95, true);
  const ripeMat = paint(CROP_RIPE, 0.7, 0, { side: THREE.DoubleSide });
  const field = cropField(z1, ZX[1] - 5.9, ZX[1] + 5.9, -6.6, 4.6, 0.42, 0.36, ripeGeo, ripeMat, 5);
  const cb = combine(z1);
  const CX = ZX[1] + 1.6; // the combine's line
  const SW = 3.5; // half the header width
  const tc = tractorCart(z1);

  // --- storage: three bins, a bucket elevator with spouts, a catwalk
  const z2 = zones[2];
  const bins = [
    silo(z2, ZX[2] - 3.4, -3.2, 2.1, 5.6, true),
    silo(z2, ZX[2] + 1.6, -3.4, 2.1, 5.6, false),
    silo(z2, ZX[2] + 4.4, 1.6, 1.5, 4.2, false),
  ];
  const ex = ZX[2] - 0.9, ez = 0.4;
  const leg = metal(0xbfc7cc, 0.32);
  box(z2, 0.7, 10.5, 0.7, paint(0xd8dde0, 0.4, 0.4), ex, 0, ez, 0.03);
  box(z2, 1.2, 0.9, 1.0, paint(0xd8dde0, 0.4, 0.4), ex, 10.5, ez, 0.06);
  for (let y = 1.5; y < 10; y += 1.5) for (const s of [-1, 1]) rod(z2, [ex + s * 0.5, y, ez + 0.5], [ex - s * 0.5, y + 1.5, ez + 0.5], 0.02, leg, 4);
  box(z2, 1.4, 1.0, 1.6, paint(0x3a4247, 0.5, 0.4), ex - 1.2, 0, ez + 0.8, 0.05); // intake pit cover + receiving hopper
  const spoutEnds: [number, number, number][] = [[ZX[2] - 3.4, 6.9 + 1.3, -3.2], [ZX[2] + 1.6, 6.9 + 1.3, -3.4], [ZX[2] + 4.4, 5.6 + 0.9, 1.6]];
  spoutEnds.forEach((e) => rod(z2, [ex, 10.5, ez], e, 0.12, leg, 12));
  beam(z2, [ex, 8.0, ez], [ZX[2] - 3.4, 8.0, -3.2], 0.5, 0.06, metal(0x9aa3a8, 0.4));
  beam(z2, [ex, 8.0, ez], [ZX[2] + 1.6, 8.0, -3.4], 0.5, 0.06, metal(0x9aa3a8, 0.4));
  for (const e of [[ZX[2] - 3.4, -3.2], [ZX[2] + 1.6, -3.4]]) rod(z2, [ex, 8.5, ez], [e[0], 8.5, e[1]], 0.02, paint(C.safety, 0.5), 6);
  const grain = many(z2, new THREE.SphereGeometry(0.07, 6, 4), glow(0xe8c36a, 0.6), Array.from({ length: 24 }, () => mx(0, -5, 0)), false);
  void bins;

  // --- to market (processing): weighbridge with a loaded truck; the grading and bagging shed
  const z3 = zones[3];
  const disp = weighbridge(z3, ZX[3] - 0.6, 2.2);
  const lorry = truck(z3, ZX[3] - 0.6, 2.2, 0, 0xd8dde0, 0xe7ebee, true);
  lorry.scale.setScalar(0.72);
  const sk = sackGeo();
  const sackM = paint(0xe9e3d3, 0.9, 0);
  const onTruck: O3[] = [];
  for (let l = 0; l < 3; l++) for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) onTruck.push(mx(-3.28 + i * 0.58, 1.43 + l * 0.32, -0.62 + j * 0.62, (l % 2) * 0.05));
  many(lorry, sk, sackM, onTruck);
  // the shed: a portal frame, roof over the back half (a cutaway), grader and bagger inside
  const shed = group(z3, ZX[3] + 0.2, 0, -4.2);
  const frameM = paint(0x5d676d, 0.45, 0.5);
  for (const x of [-5.6, -1.9, 1.9, 5.6]) {
    for (const s of [-1, 1]) box(shed, 0.3, 4.2, 0.3, frameM, x, 0, s * 2.2);
    rod(shed, [x, 4.2, -2.2], [x, 5.3, 0], 0.13, frameM, 8);
    rod(shed, [x, 5.3, 0], [x, 4.2, 2.2], 0.13, frameM, 8);
  }
  const roof = box(shed, 11.6, 0.06, 2.45, new THREE.MeshStandardMaterial({ color: 0xc3cacf, roughness: 0.42, metalness: 0.45, normalMap: galv(10, 1).normalMap }), 0, 4.72, -1.05);
  roof.rotation.x = -0.46;
  const grader = group(shed, -2.6, 0, -0.3);
  box(grader, 2.8, 0.9, 1.4, paint(0x3f6f8f, 0.4, 0.3), 0, 0, 0, 0.05);
  const deck = group(grader, 0, 1.1, 0);
  for (let i = 0; i < 3; i++) {
    const d = box(deck, 2.6, 0.06, 1.2, metal(0xbfc7cc, 0.3), 0, i * 0.32, 0);
    d.rotation.z = -0.12;
  }
  for (const s of [-1, 1]) box(deck, 2.7, 1.0, 0.06, paint(0x3f6f8f, 0.4, 0.3), 0, -0.1, s * 0.62);
  lathe(grader, [[0.001, 0], [0.25, 0], [0.7, 0.9], [0.72, 1.1], [0.001, 1.1]], metal(0xbfc7cc, 0.3), 1.0, 2.05, 0, 24);
  const bag = group(shed, 1.6, 0, 0.2);
  lathe(bag, [[0.12, 1.2], [0.6, 2.2], [0.62, 2.8], [0.001, 2.82]], metal(0xbfc7cc, 0.3), 0, 0, 0, 24);
  for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as [number, number][]) rod(bag, [a, 0, b], [a * 0.8, 2.2, b * 0.8], 0.05, frameM, 6);
  box(bag, 1.2, 0.4, 1.0, paint(0x2a3034, 0.5, 0.3), 0, 0, 0, 0.04);
  const fillSack = new THREE.Mesh(sk, sackM);
  fillSack.rotation.y = Math.PI / 2;
  fillSack.castShadow = true;
  bag.add(fillSack);
  const belt = group(shed, 3.6, 0, 0.2);
  box(belt, 2.4, 0.08, 0.7, rubber(), 0, 0.75, 0);
  for (const s of [-1, 1]) box(belt, 2.4, 0.2, 0.06, metal(C.alu, 0.3), 0, 0.62, s * 0.38);
  for (const x of [-1.0, 1.0]) for (const s of [-1, 1]) box(belt, 0.06, 0.62, 0.06, metal(C.alu, 0.3), x, 0, s * 0.3);
  const moving = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(sk, sackM);
    m.castShadow = true;
    m.rotation.y = Math.PI / 2;
    belt.add(m);
    return m;
  });
  const stackM: O3[] = [];
  for (let l = 0; l < 4; l++) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) stackM.push(mx(i * 0.62 - 0.6 + (l % 2) * 0.05, 0.4 + l * 0.32, j * 0.58 - 0.3, l % 2 ? Math.PI / 2 : 0));
  [2.6, 5.0].forEach((x) => {
    const pg = group(z3, ZX[3] + x, 0, -1.0);
    const pm = new THREE.Mesh((() => { const pgeo = new THREE.BoxGeometry(1.6, 0.2, 1.2).translate(0, 0.1, 0); return pgeo; })(), paint(C.wood, 0.82, 0));
    pm.castShadow = pm.receiveShadow = true;
    pg.add(pm);
    many(pg, sk, sackM, stackM);
  });
  blob(shed, 12, 5, 0, 0, 0.4);

  zones.forEach((z: O3) => (z.userData.h = 9));
  return {
    root,
    zones,
    anchors: [[ZX[0], 0, -1.2], [ZX[1] + 0.6, 0, -1.2], [ZX[2] - 0.9, 0, -1.4], [ZX[3], 0, -2.6]],
    labelH: [9.5, 9.5, 12.8, 9.5],
    update(t: number) {
      // irrigation travels slowly across the field; sprays shimmer
      irr.g.position.x = ZX[0] - 1.6 + 3.2 * clamp01(t / 30);
      irr.sprays.material.opacity = 0.12 + 0.05 * Math.sin(t * 7);
      leds.forEach((l: O3, i: number) => (l.visible = cycle(t, 2, i * 0.6) < 0.5));
      // the combine advances along its swath; the reel turns; crops it has passed become stubble
      cb.g.position.set(CX, 0, Math.min(-3.2 + 0.28 * t, 0.4));
      cb.reel.rotation.x = -t * 2.4;
      const front = cb.g.position.z + 3.6 + 0.8;
      field.pts.forEach(([x, z, ry, s], i) => {
        const inSwath = Math.abs(x - CX) < SW;
        const done = x < CX - SW; // an earlier pass, already harvested
        const cutNow = (inSwath && z < front) || done;
        field.im.setMatrixAt(i, mx(x, 0, z, ry, cutNow ? [s, 0.16, s] : s));
      });
      field.im.instanceMatrix.needsUpdate = true;
      tc.g.position.set(CX - 5.0, 0, cb.g.position.z - 0.6);
      tc.fill.position.y = 0.6 + 0.35 * clamp01(t / 18);
      // grain from the elevator head runs down the first spout
      const a = [ex, 10.5, ez];
      const b = spoutEnds[Math.floor(t / 6) % 3];
      for (let i = 0; i < 24; i++) {
        const ph = (t * 0.6 + i / 24) % 1;
        grain.setMatrixAt(i, mx(a[0] + (b[0] - a[0]) * ph, a[1] + (b[1] - a[1]) * ph + 0.12, a[2] + (b[2] - a[2]) * ph));
      }
      grain.instanceMatrix.needsUpdate = true;
      disp.update(t);
      // grading deck shakes; sacks fill at the bagger and ride the belt to the stack
      deck.position.x = Math.sin(t * 28) * 0.02;
      const bagC = cycle(t, 4);
      fillSack.scale.setScalar(0.5 + 0.5 * ease(clamp01(bagC / 0.7)));
      fillSack.position.set(0, 0.6, 0);
      moving.forEach((m: O3, i: number) => {
        const ph = (t * 0.25 + i / 3) % 1;
        m.position.set(-1.1 + ph * 2.2, 0.98, 0);
      });
    },
  };
}

void accentGlow;
