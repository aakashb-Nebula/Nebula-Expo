/**
 * The CGI layer's shared kit: physically based materials, procedural textures (generated in code, never photographs),
 * and geometry helpers that build technical models from exact dimensions. Units are metres-like and match the
 * diorama's work-area coordinates (zones at x = -27, -9, 9, 27).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export { THREE };
/* eslint-disable @typescript-eslint/no-explicit-any */
export type O3 = any;
export type XYZ = [number, number, number];

const memo = new Map<string, any>();
function once<T>(k: string, f: () => T): T {
  if (!memo.has(k)) memo.set(k, f());
  return memo.get(k) as T;
}

// ---------------------------------------------------------------- deterministic noise (no Math.random: stills repeat)
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------------------------------------------------------------- procedural textures
function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c: HTMLCanvasElement, srgb: boolean, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** a normal map from a height function h(u, v) in 0..1 (tiling) */
function normalFrom(w: number, h: number, height: (u: number, v: number) => number, strength: number) {
  const c = canvas(w, h);
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = height(x / w, y / h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H[y * w + ((x + 1) % w)] - H[y * w + ((x - 1 + w) % w)]) * strength;
      const dy = (H[((y + 1) % h) * w + x] - H[((y - 1 + h) % h) * w + x]) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** corrugated sheet (silos, cladding): sine profile across u */
export function corrugation(rx: number, ry = 1) {
  const c = once('corr', () => normalFrom(64, 4, (u) => Math.sin(u * Math.PI * 2 * 4), 6));
  return tex(c, false, rx, ry);
}

/** ploughed soil: furrows along v plus fine clods */
export function furrows(rx: number, ry: number) {
  const r = rng(7);
  const n = Array.from({ length: 64 * 64 }, () => r());
  const c = once('furrow', () => normalFrom(64, 64, (u, v) => Math.sin(u * Math.PI * 2 * 6) * 0.7 + n[Math.floor(v * 64) * 64 + Math.floor(u * 64)] * 0.35, 3));
  return tex(c, false, rx, ry);
}

/** fine speckle (granite, concrete, painted floor) as a colour map around a base colour */
export function speckle(base: string, spread: number, rx = 1, ry = 1, seed = 3) {
  const c = once(`speckle${base}${spread}${seed}`, () => {
    const cv = canvas(256, 256);
    const g = cv.getContext('2d')!;
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    const r = rng(seed);
    for (let i = 0; i < 9000; i++) {
      const v = (r() - 0.5) * spread;
      g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
      g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
    }
    return cv;
  });
  return tex(c, true, rx, ry);
}

/** a soft round contact shadow (ambient occlusion under objects) */
function blobTex() {
  return once('blob', () => {
    const c = canvas(128, 128);
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  });
}

/** a screen drawn in code (control panels, patient monitors, dashboards); call update(t) per frame */
export function screen(w: number, h: number, draw: (g: CanvasRenderingContext2D, t: number, w: number, h: number) => void, fps = 12) {
  const c = canvas(w, h);
  const g = c.getContext('2d')!;
  const t0 = new THREE.CanvasTexture(c);
  t0.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: t0, toneMapped: false });
  let last = -1;
  return {
    mat,
    update(t: number) {
      const f = Math.floor(t * fps);
      if (f === last) return;
      last = f;
      draw(g, t, w, h);
      t0.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- materials (cached by their parameters)
export function paint(hex: number, rough = 0.42, metal = 0.12, extra: any = {}) {
  return once(`p${hex}|${rough}|${metal}|${JSON.stringify(extra)}`, () => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal, ...extra }));
}
export const metal = (hex: number, rough = 0.32) => paint(hex, rough, 0.92);
export const rubber = () => paint(0x17191b, 0.88, 0);
export const glass = (tint = 0xbcd6e4, op = 0.22) =>
  once(`g${tint}${op}`, () => new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.04, metalness: 0, transparent: true, opacity: op, envMapIntensity: 1.6, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }));
export const glow = (hex: number, k = 2.2) => once(`e${hex}${k}`, () => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: hex, emissiveIntensity: k, roughness: 0.5 }));
/** the sector's light (shared materials recoloured every frame, so a scene is built once per family) */
let accG: any = null;
let accP: any = null;
export const accentGlow = () => (accG ||= new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x5fc9c0, emissiveIntensity: 1.3, roughness: 0.5 }));
export const accentPaint = () => (accP ||= new THREE.MeshStandardMaterial({ color: 0x5fc9c0, roughness: 0.35, metalness: 0.2 }));
export function setAccent(hex: number) {
  accentGlow().emissive.setHex(hex);
  accentPaint().color.setHex(hex);
}
/** galvanised corrugated steel: silo walls, cladding */
export const galv = (rx: number, ry = 1, hex = 0xc9d0d4) => once(`gv${rx}|${ry}|${hex}`, () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.34, metalness: 0.85, normalMap: corrugation(rx, ry), normalScale: new THREE.Vector2(0.9, 0.9) }));

// ---------------------------------------------------------------- geometry helpers (each returns its mesh / group)
function shadowed(m: O3, cast = true) {
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

export function group(parent: O3 | null, x = 0, y = 0, z = 0, ry = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent?.add(g);
  return g;
}

/** a box standing on y (its base), centred on x/z; r > 0 rounds its edges */
export function box(p: O3, w: number, h: number, d: number, m: O3, x = 0, y = 0, z = 0, r = 0) {
  const geo = r > 0 ? once(`rb${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r)) : once(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
  const mesh = shadowed(new THREE.Mesh(geo, m));
  mesh.position.set(x, y + h / 2, z);
  p.add(mesh);
  return mesh;
}

/** a cylinder: on axis y it stands on y (its base); on x / z it is centred at the point */
export function cyl(p: O3, r: number, len: number, m: O3, x = 0, y = 0, z = 0, axis: 'x' | 'y' | 'z' = 'y', seg = 32, r2?: number, open = false) {
  const geo = once(`c${r}|${r2 ?? r}|${len}|${seg}|${open}`, () => new THREE.CylinderGeometry(r2 ?? r, r, len, seg, 1, open));
  const mesh = shadowed(new THREE.Mesh(geo, m));
  if (axis === 'y') mesh.position.set(x, y + len / 2, z);
  else {
    mesh.position.set(x, y, z);
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    else mesh.rotation.x = Math.PI / 2;
  }
  p.add(mesh);
  return mesh;
}

export function sphere(p: O3, r: number, m: O3, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const geo = once(`s${r}`, () => new THREE.SphereGeometry(r, 32, 20));
  const mesh = shadowed(new THREE.Mesh(geo, m));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  p.add(mesh);
  return mesh;
}

export function torus(p: O3, R: number, r: number, m: O3, x = 0, y = 0, z = 0, axis: 'x' | 'y' | 'z' = 'z', arc = Math.PI * 2) {
  const geo = once(`t${R}|${r}|${arc}`, () => new THREE.TorusGeometry(R, r, 16, 64, arc));
  const mesh = shadowed(new THREE.Mesh(geo, m));
  mesh.position.set(x, y, z);
  if (axis === 'x') mesh.rotation.y = Math.PI / 2;
  if (axis === 'y') mesh.rotation.x = Math.PI / 2;
  p.add(mesh);
  return mesh;
}

/** a round bar between two points (frames, trusses, rails, legs) */
export function rod(p: O3, a: XYZ, b: XYZ, r: number, m: O3, seg = 10) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const geo = once(`r${r}|${seg}`, () => new THREE.CylinderGeometry(r, r, 1, seg));
  const mesh = shadowed(new THREE.Mesh(geo, m));
  mesh.scale.y = len;
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
  p.add(mesh);
  return mesh;
}

/** a square-section member between two points (beams, channels) */
export function beam(p: O3, a: XYZ, b: XYZ, w: number, h: number, m: O3) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const geo = once(`bm${w}|${h}`, () => new THREE.BoxGeometry(w, 1, h));
  const mesh = shadowed(new THREE.Mesh(geo, m));
  mesh.scale.y = len;
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
  p.add(mesh);
  return mesh;
}

/** a surface of revolution from a profile [[radius, y], …] */
export function lathe(p: O3, prof: [number, number][], m: O3, x = 0, y = 0, z = 0, seg = 48) {
  const geo = once(`l${JSON.stringify(prof)}|${seg}`, () => new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), seg));
  const mesh = shadowed(new THREE.Mesh(geo, m));
  mesh.position.set(x, y, z);
  p.add(mesh);
  return mesh;
}

/** an extruded outline (drawn in x/y), extruded along z, with a small bevel */
export function extrude(p: O3, key: string, shape: () => O3, depth: number, m: O3, bevel = 0.04) {
  const geo = once(`x${key}|${depth}|${bevel}`, () => {
    const g = new THREE.ExtrudeGeometry(shape(), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 48 });
    g.translate(0, 0, -depth / 2);
    return g;
  });
  const mesh = shadowed(new THREE.Mesh(geo, m));
  p.add(mesh);
  return mesh;
}

/** many copies of one part (crops, sacks, boxes, rack beams): one draw call */
export function many(p: O3, geo: O3, m: O3, mats: O3[], cast = true) {
  const im = new THREE.InstancedMesh(geo, m, mats.length);
  mats.forEach((mx, i) => im.setMatrixAt(i, mx));
  im.instanceMatrix.needsUpdate = true;
  shadowed(im, cast);
  p.add(im);
  return im;
}

export function mx(x: number, y: number, z: number, ry = 0, s: number | XYZ = 1, rx = 0, rz = 0) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sc);
}

/** contact shadow under an object (soft ambient occlusion on the floor) */
export function blob(p: O3, w: number, d: number, x = 0, z = 0, op = 0.5) {
  const m = new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, opacity: op, depthWrite: false, color: 0x000000 });
  const geo = once('blobgeo', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const mesh = new THREE.Mesh(geo, m);
  mesh.scale.set(w, 1, d);
  mesh.position.set(x, 0.015, z);
  mesh.renderOrder = -1;
  p.add(mesh);
  return mesh;
}

/** a floor pad for a work area: a thin slab with a chamfered edge and an accent strip */
export const PAD = 0.18;
export function pad(p: O3, w: number, d: number, x: number, z: number, top: O3) {
  box(p, w, PAD, d, top, x, -PAD, z, 0.06);
  const strip = accentGlow();
  box(p, w - 0.3, 0.03, 0.06, strip, x, -0.01, z + d / 2 - 0.12);
}

/** a wheel with a tyre, rim and hub, axis along x, centred at the point */
export function wheel(p: O3, r: number, w: number, x: number, y: number, z: number, rimHex = 0xd8dde0) {
  const g = group(p, x, y, z);
  const tyre = torus(g, r - w * 0.32, w * 0.42, rubber(), 0, 0, 0, 'x');
  tyre.scale.set(1.0, 1, 1);
  cyl(g, r * 0.62, w * 0.72, metal(rimHex, 0.35), 0, 0, 0, 'x', 28);
  cyl(g, r * 0.22, w * 0.86, metal(0x3a4146, 0.4), 0, 0, 0, 'x', 16);
  return g;
}

/** clip an object (its own copies of its materials) to planes: a vehicle leaves the scene at the floor's edge */
export function clipTo(obj: O3, planes: O3[]) {
  const seen = new Map<any, any>();
  obj.traverse((o: O3) => {
    if (!o.material) return;
    if (!seen.has(o.material)) {
      const m = o.material.clone();
      m.clippingPlanes = planes;
      seen.set(o.material, m);
    }
    o.material = seen.get(o.material);
  });
}

export const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** a 0..1..0 cycle of `period` seconds with holds (for machines that work, pause, return) */
export function cycle(t: number, period: number, phase = 0) {
  return (((t + phase) % period) + period) % period / period;
}

// ---------------------------------------------------------------- merged geometry (one draw call for many parts)
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** boxes [w, h, d, x, y(base), z] merged into one geometry */
export function boxesGeo(key: string, parts: [number, number, number, number, number, number][]) {
  return once(`bg${key}`, () => mergeGeometries(parts.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z))));
}

/** a block pallet (1.6 × 1.2) as one geometry, top deck at y = 0.21 */
export function palletGeo() {
  const parts: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < 3; i++) parts.push([1.6, 0.04, 0.14, 0, 0, -0.5 + i * 0.5]);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) parts.push([0.16, 0.12, 0.14, -0.72 + i * 0.72, 0.04, -0.5 + j * 0.5]);
  for (let i = 0; i < 3; i++) parts.push([1.6, 0.03, 0.14, 0, 0.16, -0.5 + i * 0.5]);
  for (let i = 0; i < 7; i++) parts.push([0.17, 0.035, 1.2, -0.71 + i * 0.237, 0.19, 0]);
  return boxesGeo('pallet', parts);
}

/** a stack of cartons (2 × 2 × layers) as one geometry, standing on y = 0 */
export function cartonsGeo(layers: number) {
  const parts: [number, number, number, number, number, number][] = [];
  for (let l = 0; l < layers; l++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) parts.push([0.76, 0.48, 0.56, -0.39 + i * 0.78, l * 0.5, -0.29 + j * 0.58]);
  return boxesGeo(`cart${layers}`, parts);
}
