/**
 * The CGI renderer for the industry scenes: one shared WebGL renderer (real-time, physically based materials,
 * procedural studio lighting, soft shadows), rendered with a transparent background and composited into the film's
 * 2D canvas exactly where the diorama sits, so the original composition, text and colours are untouched.
 * Loaded on demand (index.ts) so the rest of the film never pays for three.js.
 */
import { THREE, type O3, type XYZ, group, setAccent } from './kit';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Family } from '../dioramas';
import { BUILDERS } from './scenes';

export interface CgiScene {
  root: O3;
  /** the four work areas, left to right; each rises into place in turn */
  zones: O3[];
  /** where each work area's label stands (its base) and how tall its leader line is */
  anchors: XYZ[];
  labelH: number[];
  /** move everything for time t (seconds); `hot` is the work area the film is talking about (-1: none) */
  update(t: number, hot: number): void;
}

export type Builder = () => CgiScene;

/** the rendered window, in film design pixels (it is drawn 1:1 into the 1920×1080 film) */
export const RW = 1120;
export const RH = 720;
const FOCAL = 1380; // the original diorama camera's focal length in design pixels: the same framing
const CAM = { yaw: 0.36, pitch: 0.34, dist: 76, target: [0.5, 2.4, -0.5] as XYZ };

let R: O3 = null;
let scene: O3 = null;
let cam: O3 = null;
let floorMat: O3 = null;
let floorKey = '';
const built = new Map<string, CgiScene>();
let shown: CgiScene | null = null;

export function boot(): boolean {
  if (R) return true;
  try {
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  } catch {
    R = null;
    return false;
  }
  if (!R.getContext()) return false;
  R.setPixelRatio(1);
  R.setClearColor(0x000000, 0);
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.02;
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFShadowMap;
  // everything is cut at the floor, so a work area "builds" by rising out of it
  R.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.2)];
  R.localClippingEnabled = true;

  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(R);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pm.dispose();

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x161d22, 0.55));
  const key = new THREE.DirectionalLight(0xfff2e0, 2.7);
  key.position.set(-38, 62, 34);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -52, right: 52, top: 38, bottom: -38, near: 10, far: 180 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.035;
  key.shadow.radius = 3;
  scene.add(key);
  scene.add(key.target);
  const rim = new THREE.DirectionalLight(0x9fd6ec, 1.15);
  rim.position.set(42, 26, -44);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xc8d6ff, 0.35);
  fill.position.set(10, 10, 60);
  scene.add(fill);

  // the floor receives the shadows only; the film's own dark background shows through
  const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.5 }));
  shadowFloor.position.y = -0.176;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  cam = new THREE.PerspectiveCamera((2 * Math.atan(RH / 2 / FOCAL) * 180) / Math.PI, RW / RH, 5, 400);
  const [tx, ty, tz] = CAM.target;
  const cp = Math.cos(CAM.pitch);
  cam.position.set(tx - Math.sin(CAM.yaw) * cp * CAM.dist, ty + Math.sin(CAM.pitch) * CAM.dist, tz + Math.cos(CAM.yaw) * cp * CAM.dist);
  cam.lookAt(tx, ty, tz);
  return true;
}

/** the floor: the sector's light pooled under the scene with a fine technical grid (the original diorama floor) */
function floor(accent: string) {
  if (floorKey === accent && floorMat) return;
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const pool = g.createRadialGradient(512, 512, 0, 512, 512, 512);
  pool.addColorStop(0, hexA(accent, 0.26));
  pool.addColorStop(0.55, hexA(accent, 0.1));
  pool.addColorStop(0.97, hexA(accent, 0));
  g.fillStyle = pool;
  g.fillRect(0, 0, 1024, 1024);
  g.globalCompositeOperation = 'source-atop';
  g.strokeStyle = hexA(accent, 0.4);
  g.lineWidth = 1.2;
  for (let i = 0; i <= 1024; i += 1024 / 26) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 1024);
    g.moveTo(0, i);
    g.lineTo(1024, i);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (!floorMat) {
    floorMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(78, 78).rotateX(-Math.PI / 2), floorMat);
    m.position.set(0, -0.178, -1);
    m.renderOrder = -2;
    scene.add(m);
  } else {
    floorMat.map?.dispose();
    floorMat.map = t;
    floorMat.needsUpdate = true;
  }
  floorKey = accent;
}

function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function supports(fam: Family) {
  return fam in BUILDERS;
}

/** build (once) the scene for a family */
export function ensure(fam: Family): boolean {
  if (!boot() || !supports(fam)) return false;
  const key = fam;
  if (!built.has(key)) {
    const sc = BUILDERS[fam]!();
    sc.root.visible = false;
    scene.add(sc.root);
    built.set(key, sc);
  }
  return true;
}

/** pre-compile shaders and upload textures so the first visible frame does not stall */
export function warm(fam: Family, accent: string) {
  if (!ensure(fam)) return;
  const sc = built.get(fam)!;
  show(sc);
  floor(accent);
  sc.update(0, -1);
  R.setSize(64, 40, false);
  R.compile(scene, cam);
  R.render(scene, cam);
}

function show(sc: CgiScene) {
  if (shown === sc) return;
  if (shown) shown.root.visible = false;
  sc.root.visible = true;
  shown = sc;
}

let dcam: O3 = null;
function debugCam(d: { pos: XYZ; at: XYZ; fov?: number }) {
  dcam ||= new THREE.PerspectiveCamera(20, RW / RH, 0.5, 400);
  dcam.fov = d.fov || 20;
  dcam.updateProjectionMatrix();
  dcam.position.set(...d.pos);
  dcam.lookAt(...d.at);
  return dcam;
}

export interface Frame {
  canvas: HTMLCanvasElement;
  /** a world point → film design pixels, relative to the window's top-left */
  project(p: XYZ): [number, number];
  anchors: XYZ[];
  labelH: number[];
}

const v = () => new THREE.Vector3();
const tmp = v();

/** render one frame of a family's scene: rise[i] in 0..1 lifts work area i out of the floor */
export function frame(fam: Family, accent: string, t: number, rise: number[], hot: number, pixelScale: number): Frame | null {
  if (!ensure(fam)) return null;
  const sc = built.get(fam)!;
  show(sc);
  floor(accent);
  setAccent(parseInt(accent.replace('#', '').slice(0, 6), 16) || 0x5fc9c0);
  sc.zones.forEach((z: O3, i: number) => {
    const r = rise[i] ?? 1;
    z.visible = r > 0.001;
    z.position.y = -(1 - r) * (z.userData.h || 12);
  });
  sc.update(t, hot);
  const s = Math.max(1, Math.min(1.6, pixelScale));
  const w = Math.round(RW * s);
  const h = Math.round(RH * s);
  const el = R.domElement as HTMLCanvasElement;
  if (el.width !== w || el.height !== h) R.setSize(w, h, false);
  // development only: window.__CGI_CAM__ = { pos: [x,y,z], at: [x,y,z], fov } frames a close-up (film-lab inspection)
  const dbg = (globalThis as any).__CGI_CAM__;
  const use = dbg ? debugCam(dbg) : cam;
  R.render(scene, use);
  return {
    canvas: el,
    project: (p: XYZ) => {
      tmp.set(p[0], p[1], p[2]).project(cam);
      return [((tmp.x + 1) / 2) * RW, ((1 - tmp.y) / 2) * RH];
    },
    anchors: sc.anchors,
    labelH: sc.labelH,
  };
}

export { group };
