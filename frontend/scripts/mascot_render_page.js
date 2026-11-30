// Dev-only: poses RobotExpressive.glb and returns trimmed transparent PNGs. Loaded by /mascot-render.html
// (served by `npm run dev`), driven by scripts/render_mascot.cjs. The film never imports this.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const RW = 900;
const RH = 1100;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(RW, RH);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
// soft studio light: sky/ground fill (as in ECI's mascot scene), a warm key, a cool ECI-teal rim
scene.add(new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 2.4));
const key = new THREE.DirectionalLight(0xfff4e6, 2.4);
key.position.set(3, 6, 8);
scene.add(key);
const rim = new THREE.DirectionalLight(0x8fc9de, 2.2);
rim.position.set(-6, 4, -6);
scene.add(rim);
const fill = new THREE.DirectionalLight(0xd79a90, 0.6);
fill.position.set(-6, 1, 4);
scene.add(fill);

// 3/4 view: the robot faces screen-left, so it can stand at the right edge and look at the content
const cam = new THREE.PerspectiveCamera(26, RW / RH, 0.1, 100);
cam.position.set(4.2, 4.2, 17);
cam.lookAt(0, 2.6, 0);

let model = null;
let mixer = null;
let clips = {};
let head = null;

async function load() {
  const gltf = await new GLTFLoader().loadAsync('/eci/models/RobotExpressive.glb');
  model = gltf.scene;
  scene.add(model);
  mixer = new THREE.AnimationMixer(model);
  gltf.animations.forEach((c) => (clips[c.name] = c));
  model.traverse((o) => {
    if (o.isBone && o.name === 'Head') head = o;
  });
  return Object.keys(clips).map((k) => `${k}:${clips[k].duration.toFixed(2)}`);
}

/** trim to the alpha bounding box, pad, scale to `height` px tall */
function trimmed(height) {
  const src = renderer.domElement;
  const c = document.createElement('canvas');
  c.width = RW;
  c.height = RH;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, RW, RH).data;
  let x0 = RW, y0 = RH, x1 = 0, y1 = 0;
  for (let y = 0; y < RH; y++)
    for (let x = 0; x < RW; x++)
      if (d[(y * RW + x) * 4 + 3] > 6) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  const pad = 8;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(RW - 1, x1 + pad); y1 = Math.min(RH - 1, y1 + pad);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const s = height / h;
  const o = document.createElement('canvas');
  o.width = Math.round(w * s);
  o.height = height;
  const og = o.getContext('2d');
  og.imageSmoothingQuality = 'high';
  og.drawImage(c, x0, y0, w, h, 0, 0, o.width, o.height);
  return { png: o.toDataURL('image/png'), w: o.width, h: o.height, clipped: x0 === 0 || y0 === 0 || x1 === RW - 1 || y1 === RH - 1 };
}

/**
 * pose: { clip, frac, head?: [rx, ry, rz] (added radians), turn?: radians around y }
 */
function pose(p) {
  mixer.stopAllAction();
  const clip = clips[p.clip];
  if (!clip) throw new Error('no clip ' + p.clip);
  const a = mixer.clipAction(clip);
  a.reset();
  a.play();
  mixer.setTime(clip.duration * (p.frac ?? 0.5));
  model.rotation.y = p.turn ?? -0.45;
  if (p.head && head) {
    head.rotation.x += p.head[0];
    head.rotation.y += p.head[1];
    head.rotation.z += p.head[2];
  }
  model.updateMatrixWorld(true);
  renderer.render(scene, cam);
  return trimmed(p.height || 512);
}

window.__MASCOT__ = { load, pose };
