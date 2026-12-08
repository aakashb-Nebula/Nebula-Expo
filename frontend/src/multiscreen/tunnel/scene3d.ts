/**
 * The tunnel ball game in real-time 3D (three.js / WebGL), for one screen.
 *
 * - The camera is set so the plane z = 0 matches the real monitor exactly (metres, bottom edge at y = 0): the ball the
 *   controller places at (x, y) is drawn there, so it continues seamlessly from one monitor to the next.
 * - The ball: a glossy physically based sphere that rolls (texture turns with the distance travelled), stretches a
 *   little when fast, leaves a faint trail, carries a warm light that lights the letters and the floor, and kicks up
 *   sparks where it lands.
 * - The words: travelling towards M6 the ball writes "effica", one screen after the other; on its way back "nebula"
 *   replaces it from M6 to M1 (the controller says which word each screen spells). Each screen shows its own letters,
 *   in 3D (layered depth, brand colours): effica is written with a glowing pen; nebula arrives with the Nebula orb
 *   swirling round it. A word is removed last letter first.
 */
import { THREE, type O3 } from '../../components/film/cinema/cgi/kit';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MIRRORED, type TunnelFrame, type TunnelWord } from './tunnelLink';
import { ballMotion } from './ballMotion';
import { NEBULA_PATHS } from './nebulaGlyphs';

/** the letters of each word, first letter first: one letter per monitor (which monitor: TunnelScene.pos) */
export const SLOTS: Record<TunnelWord, string[][]> = {
  effica: [['e'], ['f'], ['f'], ['i'], ['c'], ['a']],
  nebula: [['N'], ['e'], ['b'], ['u'], ['l'], ['a']],
};
const LAST_SLOT = 5; // M6: the effica arrows sit over its "a"

const BRAND = {
  effica: { purple: '#5a3fb8', red: '#e5262c' },
  nebula: { ink: '#e4dedb', teal: '#3e6f78', plum: '#6a2d5e', grey: '#a9adb2', ember: '#c8452c' },
};

const LAYERS = 9; // depth layers of a letter
const DEPTH = 0.016; // its thickness, metres
const BOX = 0.95; // a letter's box height (ascender to descender), as a share of the screen height
const WRITE_S = 0.95; // time to write one letter
const ERASE_S = 0.5;
const STAGGER_S = 0.55;
const SWIRL_S = 0.6; // the orb swirls in before the nebula letters appear

// ------------------------------------------------------------------------------------------------- glyph textures

interface Glyph {
  tex: O3;
  halo: O3;
  /** width / height of the letter box */
  aspect: number;
}

const GH = 512; // texture height, px: the letter box (all letters share it, so their baselines line up)

function cropped(draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const wide = document.createElement('canvas');
  wide.width = 1400;
  wide.height = GH;
  const c = wide.getContext('2d')!;
  draw(c);
  const px = c.getImageData(0, 0, wide.width, GH).data;
  let lo = wide.width;
  let hi = 0;
  for (let x = 0; x < wide.width; x++) {
    for (let y = 0; y < GH; y += 2) {
      if (px[(y * wide.width + x) * 4 + 3] > 8) {
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
        break;
      }
    }
  }
  if (hi <= lo) {
    lo = 0;
    hi = 100;
  }
  const pad = 40;
  const out = document.createElement('canvas');
  out.width = hi - lo + 1 + pad * 2;
  out.height = GH;
  out.getContext('2d')!.drawImage(wide, lo - pad, 0, out.width, GH, 0, 0, out.width, GH);
  return out;
}

function drawLetter(word: TunnelWord, ch: string, withArrows: boolean) {
  return (c: CanvasRenderingContext2D) => {
    if (word === 'nebula') {
      const k = 3.25; // wordmark units -> px; baseline 101.4 -> 400 px
      // each letter's left edge in the wordmark, so it starts at x = 420 like the effica letters (then cropped)
      const left: Record<string, number> = { N: 163, e: 232, b: 289, u: 341, l: 407, a: 425 };
      c.save();
      c.translate(420 - (left[ch] ?? 0) * k, 400 - 101.4 * k);
      c.scale(k, k);
      c.fillStyle = BRAND.nebula.ink;
      c.fill(new Path2D(NEBULA_PATHS[ch]));
      c.restore();
      return;
    }
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.font = ch === 'e' ? 'italic 800 370px "Century Gothic", "Trebuchet MS", Arial, sans-serif' : '700 370px "Century Gothic", "Trebuchet MS", Arial, sans-serif';
    c.fillStyle = ch === 'e' ? BRAND.effica.purple : BRAND.effica.red;
    c.fillText(ch, 420, 400);
    if (withArrows) {
      // the three arrows over the "a"
      const w = c.measureText(ch).width;
      c.fillStyle = BRAND.effica.purple;
      for (let i = 0; i < 3; i++) {
        const x = 420 + w * 0.18 + i * 62;
        const y = 150;
        c.beginPath();
        c.moveTo(x, y - 34);
        c.lineTo(x + 34, y);
        c.lineTo(x, y + 34);
        c.lineTo(x + 20, y);
        c.closePath();
        c.fill();
      }
    }
  };
}

function makeGlyph(word: TunnelWord, ch: string, withArrows: boolean): Glyph {
  const canvas = cropped(drawLetter(word, ch, withArrows));
  // a soft light plate behind the letter, so the brand colours read on the dark screen
  const halo = document.createElement('canvas');
  halo.width = canvas.width;
  halo.height = GH;
  const h = halo.getContext('2d')!;
  h.filter = 'blur(26px)';
  h.globalAlpha = 0.95;
  for (let i = 0; i < 2; i++) h.drawImage(canvas, 0, 0);
  const mk = (cv: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { tex: mk(canvas), halo: mk(halo), aspect: canvas.width / GH };
}

// ------------------------------------------------------------------------------------------------- letter material

const LETTER_VS = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const LETTER_FS = /* glsl */ `
  uniform sampler2D map;
  uniform float progress; // 0 hidden .. 1 fully written
  uniform float radial;   // 0: written left to right (a pen), 1: grows from the centre (the orb)
  uniform float shade;    // 0 front face .. 1 back layer
  uniform float time;
  uniform vec3 edgeColor;
  uniform float sheen;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(map, vUv);
    float s = mix(vUv.x * 0.86 + (1.0 - vUv.y) * 0.14, length(vUv - 0.5) * 1.35, radial);
    s += sin(vUv.y * 31.0 + time * 4.0) * 0.012 + sin(vUv.x * 17.0 - time * 2.0) * 0.008;
    float edge = progress * 1.16 - 0.08;
    float vis = 1.0 - smoothstep(edge - 0.015, edge + 0.015, s);
    float a = c.a * vis;
    if (a < 0.45) discard;
    vec3 col = c.rgb;
    // depth: the layers behind the face are darker, the deepest nearly black
    col *= mix(1.0, 0.28, pow(shade, 0.7));
    // a light sweep across the face from time to time
    float band = fract(time * 0.09 + vUv.y * 0.12) * 2.4 - 0.7;
    col += (1.0 - shade) * sheen * 0.35 * (1.0 - smoothstep(0.0, 0.09, abs(vUv.x - band)));
    // the glowing pen edge while writing or removing
    float writing = step(0.002, progress) * step(progress, 0.998);
    float glow = writing * (1.0 - smoothstep(0.0, 0.05, abs(s - edge)));
    col += edgeColor * glow * 2.4;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface Letter {
  root: O3;
  u: { progress: { value: number }; radial: { value: number }; time: { value: number } };
  halo: O3;
  x: number;
  w: number;
}

function makeLetter(g: Glyph, height: number, radial: boolean, edge: string): Letter {
  const root = new THREE.Group();
  const width = g.aspect * height;
  const shared = {
    map: { value: g.tex },
    progress: { value: 0 },
    radial: { value: radial ? 1 : 0 },
    time: { value: 0 },
    edgeColor: { value: new THREE.Color(edge) },
    sheen: { value: 1 },
  };
  const geo = new THREE.PlaneGeometry(width, height);
  for (let k = 0; k < LAYERS; k++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, shade: { value: k / (LAYERS - 1) } },
      vertexShader: LETTER_VS,
      fragmentShader: LETTER_FS,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.z = -(k / (LAYERS - 1)) * DEPTH;
    m.renderOrder = 2;
    root.add(m);
  }
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.05, height * 1.05),
    new THREE.MeshBasicMaterial({ map: g.halo, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.32, 0.32, 0.36) }),
  );
  halo.position.z = -DEPTH - 0.004;
  halo.renderOrder = 1;
  root.add(halo);
  return { root, u: shared, halo, x: 0, w: width };
}

// ------------------------------------------------------------------------------------------------- the Nebula orb

function makeOrb(): { root: O3; rings: O3[]; mats: O3[] } {
  const root = new THREE.Group();
  const colors = [BRAND.nebula.teal, BRAND.nebula.plum, BRAND.nebula.grey, BRAND.nebula.ember, BRAND.nebula.teal];
  const tilts = [
    [0.1, 0.0, 0.0],
    [1.15, 0.35, 0.2],
    [0.55, -0.9, 0.4],
    [-0.6, 0.5, -0.9],
    [1.5, 1.1, 0.0],
  ];
  const rings: O3[] = [];
  const mats: O3[] = [];
  colors.forEach((c, i) => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(c), roughness: 0.32, metalness: 0.35, clearcoat: 0.8, transparent: true, opacity: 1,
      emissive: new THREE.Color(c), emissiveIntensity: 0.25,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, i === 0 ? 0.055 : 0.042, 18, 120), mat);
    ring.rotation.set(tilts[i][0], tilts[i][1], tilts[i][2]);
    const holder = new THREE.Group();
    holder.add(ring);
    root.add(holder);
    rings.push(holder);
    mats.push(mat);
  });
  return { root, rings, mats };
}

// ------------------------------------------------------------------------------------------------- small textures

function radialTexture(inner: string, outer: string, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, outer);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** the ball's skin: coral with two cream bands (great circles), so the roll is visible */
function ballTexture() {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#b8402c');
  base.addColorStop(0.5, '#f26c4a');
  base.addColorStop(1, '#b8402c');
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  const band = (tilt: number, phase: number, color: string, width: number) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    for (let i = 0; i <= 256; i++) {
      const lon = (i / 256) * Math.PI * 2;
      const lat = Math.atan(Math.tan(tilt) * Math.sin(lon + phase));
      const x = (i / 256) * W;
      const y = H / 2 - (lat / (Math.PI / 2)) * (H / 2);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  };
  band(0.95, 0, '#ffe9dc', 26);
  band(-0.95, 0.6, '#2f5d66', 16);
  band(0.2, 1.7, 'rgba(255,233,220,0.55)', 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------------------------------------------- sparks

class Sparks {
  readonly points: O3;
  private n = 240;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private col: Float32Array;
  private next = 0;

  constructor() {
    this.pos = new Float32Array(this.n * 3);
    this.vel = new Float32Array(this.n * 3);
    this.life = new Float32Array(this.n);
    this.col = new Float32Array(this.n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('life', new THREE.BufferAttribute(this.life, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float life; attribute vec3 color; uniform float scale; varying float vLife; varying vec3 vCol;
        void main() {
          vLife = life; vCol = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = scale * (0.006 + 0.006 * life) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vLife; varying vec3 vCol;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (vLife <= 0.0 || d > 0.5) discard;
          gl_FragColor = vec4(vCol * (1.4 - d * 2.0) * vLife, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setScale(px: number) {
    this.points.material.uniforms.scale.value = px;
  }

  emit(x: number, y: number, z: number, color: O3, count: number, speed: number, up = 0) {
    for (let i = 0; i < count; i++) {
      const k = this.next;
      this.next = (this.next + 1) % this.n;
      this.pos.set([x, y, z], k * 3);
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random());
      this.vel.set([Math.cos(a) * s, Math.abs(Math.sin(a)) * s * 0.8 + up, (Math.random() - 0.5) * s * 0.6], k * 3);
      this.life[k] = 0.6 + Math.random() * 0.4;
      this.col.set([color.r, color.g, color.b], k * 3);
    }
  }

  update(dt: number) {
    for (let k = 0; k < this.n; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt * 1.4;
      this.vel[k * 3 + 1] -= 0.9 * dt;
      for (let j = 0; j < 3; j++) this.pos[k * 3 + j] += this.vel[k * 3 + j] * dt;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.life.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }
}

// ------------------------------------------------------------------------------------------------- the scene

type Phase = 'idle' | 'out' | 'in';

export class TunnelScene {
  private R: O3;
  private composer: O3;
  private bloom: O3;
  private scene: O3;
  private cam: O3;
  private w = 0.531;
  private h = 0.299;
  private r = 0.028;
  private last = 0;

  private balls: { outer: O3; mesh: O3; light: O3 }[] = [];
  private ghosts: O3[] = [];
  private shadows: O3[] = [];
  private glowL: O3;
  private glowR: O3;
  private backdrop: O3;
  private dust: O3;
  private sparks = new Sparks();
  private prevY: number[] = [];
  /** the logo show: the ball shrinks away where it rests, and grows back when the game resumes */
  private ballVis = 1;
  private lastBall: { x: number; y: number; spin: number } | null = null;

  private slot: number;
  /** this screen's place in the word (0 = first letter): the monitors face the visitors from the robots' far side,
   *  so M6 is on their left and the words are spelled from M6 to M1 (M1 to M6 with ?mirror=0) */
  private pos: number;
  private glyphs = new Map<string, Glyph>();
  private orb = makeOrb();
  private orbMode: 'none' | 'swirl' | 'rest' = 'none';
  private orbT = 0;
  private word: TunnelWord | null = null;
  private letters: Letter[] = [];
  private phase: Phase = 'idle';
  private phaseT = 0;
  private target: TunnelWord | null = null;
  private first = true;
  private wordRoot: O3;

  /** @param slot which screen this is: 0 = M1 ... 5 = M6 */
  constructor(private canvas: HTMLCanvasElement, slot: number) {
    this.slot = Math.max(0, Math.min(LAST_SLOT, slot));
    this.pos = MIRRORED ? LAST_SLOT - this.slot : this.slot;
    const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    if (!R.getContext()) throw new Error('no WebGL');
    this.R = R;
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 1.05;
    R.setClearColor(0x0d0b0d, 1);

    const scene = new THREE.Scene();
    this.scene = scene;
    scene.fog = new THREE.Fog(0x0d0b0d, 0.7, 2.2);
    const pm = new THREE.PMREMGenerator(R);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;

    this.cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.01, 10);

    // light
    scene.add(new THREE.AmbientLight(0xbdd1cf, 0.25));
    const key = new THREE.DirectionalLight(0xfff1e6, 1.6);
    key.position.set(-0.4, 0.9, 0.8);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x5f9aa5, 1.1);
    rim.position.set(0.5, 0.4, -0.8);
    scene.add(rim);

    // backdrop: a deep teal glow that breathes slowly
    this.backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 2.4),
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 } },
        depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
          uniform float time; varying vec2 vUv;
          void main() {
            vec2 p = vUv - vec2(0.5, 0.46);
            float r = length(p * vec2(1.0, 1.7));
            float wave = 0.5 + 0.5 * sin(p.x * 6.0 + time * 0.25) * sin(p.y * 5.0 - time * 0.18);
            // linear colours (the output turns them into screen colours): a dark room, a deep teal glow
            vec3 bg = vec3(0.004, 0.0035, 0.004);
            vec3 teal = vec3(0.024, 0.062, 0.075);
            vec3 plum = vec3(0.07, 0.025, 0.065);
            vec3 col = mix(teal, plum, wave * 0.4) * (1.0 - smoothstep(0.0, 0.6, r)) + bg;
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.backdrop.position.set(0, 0.35, -1.6);
    scene.add(this.backdrop);

    // the floor the ball rolls on: dark, glossy, a faint grid fading into the distance
    const grid = document.createElement('canvas');
    grid.width = grid.height = 256;
    const gg = grid.getContext('2d')!;
    gg.fillStyle = '#0f0d10';
    gg.fillRect(0, 0, 256, 256);
    gg.strokeStyle = 'rgba(189,209,207,0.35)';
    gg.lineWidth = 2;
    gg.strokeRect(0, 0, 256, 256);
    const gt = new THREE.CanvasTexture(grid);
    gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
    gt.repeat.set(24, 16);
    gt.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 4),
      new THREE.MeshStandardMaterial({ map: gt, color: new THREE.Color(0.16, 0.17, 0.19), roughness: 0.4, metalness: 0.0, envMapIntensity: 0.12 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -1.9);
    scene.add(floor);
    // the front edge: a thin light line where the ball runs
    const lip = new THREE.Mesh(
      new THREE.BoxGeometry(6, 0.0025, 0.004),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.68, 0.67) }),
    );
    lip.position.set(0, 0.0012, 0.03);
    scene.add(lip);

    // dust drifting in the depth
    const N = 260;
    const dp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) dp.set([(Math.random() - 0.5) * 2.2, Math.random() * 0.9, -Math.random() * 1.4 - 0.05], i * 3);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(
      dg,
      new THREE.PointsMaterial({ color: 0xbdd1cf, size: 0.0035, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    scene.add(this.dust);

    // the edge glow: where the ball is about to leave
    const gmat = () =>
      new THREE.MeshBasicMaterial({ map: radialTexture('rgba(189,209,207,1)', 'rgba(189,209,207,0)'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.glowL = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.3), gmat());
    this.glowR = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.3), gmat());
    scene.add(this.glowL, this.glowR);

    // the balls (two: one leaving, one arriving on the same screen, rare), their shadows and trails
    const tex = ballTexture();
    const shadowTex = radialTexture('rgba(0,0,0,0.85)', 'rgba(0,0,0,0)');
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 64, 48),
        new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.26, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.3 }),
      );
      const outer = new THREE.Group();
      outer.add(mesh);
      const light = new THREE.PointLight(0xff9a78, 0, 0.45, 1.6);
      outer.add(light);
      outer.visible = false;
      scene.add(outer);
      this.balls.push({ outer, mesh, light });
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      sh.visible = false;
      scene.add(sh);
      this.shadows.push(sh);
    }
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Mesh(
        new THREE.SphereGeometry(1, 24, 16),
        new THREE.MeshBasicMaterial({ color: 0xf06a48, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      g.visible = false;
      scene.add(g);
      this.ghosts.push(g);
    }
    scene.add(this.sparks.points);

    // the words
    this.wordRoot = new THREE.Group();
    scene.add(this.wordRoot);
    this.orb.root.visible = false;
    scene.add(this.orb.root);

    // glow on bright things (the pen edge, the sparks, the ball's highlight)
    this.composer = new EffectComposer(R);
    this.composer.addPass(new RenderPass(scene, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.78);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  dispose() {
    this.R.dispose();
    this.composer?.dispose?.();
  }

  private resize(geo: { w: number; h: number; r: number }) {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const W = Math.max(1, this.canvas.clientWidth);
    const H = Math.max(1, this.canvas.clientHeight);
    const changed = geo.w !== this.w || geo.h !== this.h || geo.r !== this.r;
    this.w = geo.w;
    this.h = geo.h;
    this.r = geo.r;
    if (this.canvas.width !== Math.round(W * dpr) || this.canvas.height !== Math.round(H * dpr) || changed) {
      this.R.setPixelRatio(dpr);
      this.R.setSize(W, H, false);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(W, H);
      this.bloom.resolution.set(W / 2, H / 2);
      // the plane z = 0 spans the monitor's width exactly; the bottom edge is y = 0
      const D = 0.6;
      const visH = this.w / (W / H);
      this.cam.aspect = W / H;
      this.cam.fov = (2 * Math.atan(visH / 2 / D) * 180) / Math.PI;
      this.cam.position.set(0, visH / 2, D);
      this.cam.lookAt(0, visH / 2, 0);
      this.cam.updateProjectionMatrix();
      this.sparks.setScale(H * dpr * 0.9);
      this.glowL.position.set(-this.w / 2, this.h * 0.35, 0.01);
      this.glowR.position.set(this.w / 2, this.h * 0.35, 0.01);
      if (changed) this.rebuildWord();
    }
  }

  // ------------------------------------------------------------------------------------------- words

  private glyph(word: TunnelWord, ch: string, arrows: boolean): Glyph {
    const key = `${word}:${ch}:${arrows}`;
    let g = this.glyphs.get(key);
    if (!g) {
      g = makeGlyph(word, ch, arrows);
      this.glyphs.set(key, g);
    }
    return g;
  }

  private letterHeight() {
    return this.h * BOX;
  }

  /** the orb's place beside the N on M1, as in the logo */
  private orbRestSpot() {
    const hgt = this.letterHeight();
    return { x: -this.w * 0.24, y: this.h * 0.5, s: hgt * 0.16 };
  }

  private buildWord(word: TunnelWord) {
    for (const l of this.letters) this.wordRoot.remove(l.root);
    this.letters = [];
    const chars = SLOTS[word][this.pos] ?? [];
    const hgt = this.letterHeight();
    const made = chars.map((ch, i) =>
      makeLetter(
        this.glyph(word, ch, word === 'effica' && ch === 'a' && this.pos === LAST_SLOT),
        hgt,
        word === 'nebula',
        word === 'nebula' ? '#bdd1cf' : '#ffd2c2',
      ),
    );
    const gap = -hgt * 0.1; // the glyph boxes have padding: pull letters together
    const total = made.reduce((a, l) => a + l.w, 0) + gap * Math.max(0, made.length - 1);
    const shift = word === 'nebula' && this.pos === 0 ? this.w * 0.06 : 0; // room for the orb on M1
    let x = -total / 2 + shift;
    for (const l of made) {
      l.x = x + l.w / 2;
      l.root.position.set(l.x, this.h * 0.52, -0.05);
      x += l.w + gap;
      this.wordRoot.add(l.root);
    }
    this.letters = made;
    this.word = word;
  }

  private rebuildWord() {
    if (!this.word) return;
    const p = this.letters.map((l) => l.u.progress.value);
    this.buildWord(this.word);
    this.letters.forEach((l, i) => (l.u.progress.value = p[i] ?? 1));
  }

  private stepWords(dt: number, time: number) {
    // start the next change once the current one is over
    if (this.phase === 'idle' && this.target !== this.word) {
      if (this.first) {
        // the page just opened: show the current word at once
        this.first = false;
        if (this.target) {
          this.buildWord(this.target);
          this.letters.forEach((l) => (l.u.progress.value = 1));
          if (this.target === 'nebula' && this.pos === 0) this.orbMode = 'rest';
        }
        return;
      }
      if (this.word && this.letters.length) this.phase = 'out';
      else if (this.target) {
        this.buildWord(this.target);
        this.phase = 'in';
        if (this.target === 'nebula') {
          this.orbMode = 'swirl';
          this.orbT = 0;
        }
      } else this.word = null;
      this.phaseT = 0;
    }
    this.first = false;
    this.phaseT += dt;
    const n = this.letters.length;
    if (this.phase === 'out') {
      // last letter first
      let done = true;
      this.letters.forEach((l, i) => {
        const order = n - 1 - i;
        const u = Math.min(1, Math.max(0, (this.phaseT - order * STAGGER_S * 0.6) / ERASE_S));
        if (u < 1) done = false;
        l.u.progress.value = 1 - u;
      });
      if (this.word === 'nebula' && this.pos === 0 && this.orbMode === 'rest') {
        this.orbMode = 'swirl';
        this.orbT = 1.2; // the resting orb leaves with the N
      }
      if (done) {
        for (const l of this.letters) this.wordRoot.remove(l.root);
        this.letters = [];
        this.word = null;
        this.phase = 'idle';
      }
    } else if (this.phase === 'in') {
      const lead = this.word === 'nebula' ? SWIRL_S : 0;
      let done = true;
      this.letters.forEach((l, i) => {
        const u = Math.min(1, Math.max(0, (this.phaseT - lead - i * STAGGER_S) / WRITE_S));
        if (u < 1) done = false;
        l.u.progress.value = u < 1 ? 1 - (1 - u) * (1 - u) : 1;
      });
      if (done) this.phase = 'idle';
    }
    // sparks from the pen
    for (const l of this.letters) {
      const p = l.u.progress.value;
      if (p > 0.02 && p < 0.98 && Math.random() < 0.7) {
        const hgt = this.letterHeight();
        const isNeb = this.word === 'nebula';
        const ang = Math.random() * Math.PI * 2;
        const x = isNeb ? l.x + Math.cos(ang) * p * l.w * 0.5 : l.x - l.w / 2 + p * l.w;
        const y = isNeb ? l.root.position.y + Math.sin(ang) * p * hgt * 0.5 : l.root.position.y + (Math.random() - 0.5) * hgt * 0.55;
        this.sparks.emit(x, y, -0.04, isNeb ? new THREE.Color(0.75, 0.9, 0.88) : new THREE.Color(1, 0.55, 0.42), 2, 0.12);
      }
    }
    // the letters breathe a little, so their depth shows
    this.letters.forEach((l, i) => {
      l.root.rotation.y = 0.16 * Math.sin(time * 0.55 + this.slot * 0.9 + i * 0.7);
      l.root.rotation.x = 0.04 * Math.sin(time * 0.4 + this.slot);
      l.u.time.value = time;
      l.halo.material.opacity = (this.word === 'nebula' ? 0.22 : 0.5) * l.u.progress.value;
    });
    this.stepOrb(dt, time);
  }

  private stepOrb(dt: number, time: number) {
    const o = this.orb;
    if (this.orbMode === 'none') {
      o.root.visible = false;
      return;
    }
    o.root.visible = true;
    this.orbT += dt;
    const hgt = this.letterHeight();
    const centre = this.letters.length ? this.letters[0].root.position : { x: 0, y: this.h * 0.52 };
    const rest = this.pos === 0 && this.word === 'nebula';
    const spin = this.orbMode === 'swirl' ? 6 : 0.5;
    o.rings.forEach((r: O3, i: number) => {
      r.rotation.y += dt * spin * (0.6 + i * 0.22) * (i % 2 ? -1 : 1);
      r.rotation.z += dt * spin * 0.35;
    });
    if (this.orbMode === 'swirl') {
      // grows round the letter, spinning, then (except on M1) opens out and fades as the letter appears
      const t = this.orbT;
      if (rest && t < SWIRL_S + WRITE_S && this.phase !== 'out') {
        const u = Math.min(1, t / (SWIRL_S + WRITE_S));
        const spot = this.orbRestSpot();
        const big = hgt * 0.3;
        const s = u < 0.45 ? big * (u / 0.45) : big + (spot.s - big) * ((u - 0.45) / 0.55);
        o.root.scale.setScalar(Math.max(0.0001, s));
        o.root.position.set(centre.x + (spot.x - centre.x) * Math.max(0, (u - 0.45) / 0.55), centre.y + (spot.y - centre.y) * Math.max(0, (u - 0.45) / 0.55), 0);
        o.mats.forEach((m: O3) => (m.opacity = 1));
        if (u >= 1) this.orbMode = 'rest';
        return;
      }
      const u = Math.min(1, t / (SWIRL_S + WRITE_S * 0.9));
      const s = hgt * (u < 0.4 ? 0.3 * (u / 0.4) : 0.3 + 0.22 * (u - 0.4));
      const from = this.pos === 0 && this.phase === 'out' ? this.orbRestSpot() : null;
      o.root.scale.setScalar(Math.max(0.0001, s));
      o.root.position.set(from ? from.x : centre.x, from ? from.y : centre.y, 0);
      const fade = u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45;
      o.mats.forEach((m: O3) => (m.opacity = Math.max(0, fade)));
      if (u >= 1) this.orbMode = 'none';
      return;
    }
    // resting beside the N on M1
    const spot = this.orbRestSpot();
    o.root.scale.setScalar(spot.s * (1 + 0.03 * Math.sin(time * 1.3)));
    o.root.position.set(spot.x, spot.y, 0);
    o.mats.forEach((m: O3) => (m.opacity = 1));
  }

  // ------------------------------------------------------------------------------------------- per frame

  render(nowMs: number, latest: TunnelFrame | null, frames: TunnelFrame[]) {
    const dt = this.last ? Math.min(0.1, (nowMs - this.last) / 1000) : 1 / 60;
    this.last = nowMs;
    const time = nowMs / 1000;
    if (latest) this.resize(latest.geo);
    else this.resize({ w: this.w, h: this.h, r: this.r });
    const r = this.r;

    // the word this screen spells now
    this.target = latest?.screen.word ?? null;
    this.stepWords(dt, time);

    // the balls
    const motion = ballMotion(frames, nowMs);
    let { balls } = motion;
    const { trail } = motion;
    const logo = latest?.show === 'logo';
    if (logo && !balls.length && this.lastBall && this.ballVis > 0) {
      // the logo show begins: the ball shrinks away where it rests, with a little sparkle
      if (this.ballVis === 1) this.sparks.emit(this.lastBall.x, this.lastBall.y, 0.01, new THREE.Color(0.75, 0.9, 0.88), 24, 0.3, 0.1);
      this.ballVis = Math.max(0, this.ballVis - dt * 2.5);
      balls = [this.lastBall];
    } else if (balls.length && this.ballVis < 1) {
      // the game resumes on this screen: the ball grows back
      if (this.ballVis === 0) this.sparks.emit(balls[0].x, balls[0].y, 0.01, new THREE.Color(1, 0.62, 0.48), 24, 0.3, 0.1);
      this.ballVis = Math.min(1, this.ballVis + dt * 2.5);
    } else if (!logo) this.ballVis = 1;
    if (logo && !balls.length) this.ballVis = 0;
    if (balls.length && !(logo && balls[0] === this.lastBall)) this.lastBall = { ...balls[0] };
    const grow = this.ballVis * this.ballVis * (3 - 2 * this.ballVis);
    this.balls.forEach((B, i) => {
      const b = balls[i];
      const sh = this.shadows[i];
      if (!b) {
        B.outer.visible = false;
        sh.visible = false;
        B.light.intensity = 0;
        this.prevY[i] = NaN;
        return;
      }
      B.outer.visible = true;
      // stretch along the motion when fast
      const prev = trail[0]?.[i];
      let ang = 0;
      let st = 1;
      if (prev) {
        const vx = (b.x - prev.x) / 0.018;
        const vy = (b.y - prev.y) / 0.018;
        const v = Math.hypot(vx, vy);
        ang = Math.atan2(vy, vx);
        st = 1 + Math.min(0.16, v * 0.035);
      }
      B.outer.position.set(b.x, b.y, 0);
      B.outer.rotation.set(0, 0, ang);
      const g = Math.max(0.0001, grow);
      B.outer.scale.set(r * st * g, (r / Math.sqrt(st)) * g, (r / Math.sqrt(st)) * g);
      B.light.scale.setScalar(1 / r);
      B.mesh.rotation.set(0.35, 0, -b.spin - ang);
      B.light.intensity = 0.6 * grow;
      // the shadow on the floor: smaller and fainter the higher the ball
      const lift = Math.max(0, b.y - r);
      const k = Math.max(0, 1 - lift / 0.25);
      sh.visible = k > 0;
      sh.position.set(b.x, 0.0006, 0.002);
      sh.scale.setScalar(r * (2.6 + (1 - k) * 2));
      sh.material.opacity = 0.75 * k * grow;
      // a puff of sparks where it lands
      const py = this.prevY[i];
      if (Number.isFinite(py) && py > r + 0.006 && b.y <= r + 0.0025) this.sparks.emit(b.x, 0.004, 0.01, new THREE.Color(1, 0.62, 0.48), 14, 0.35, 0.1);
      this.prevY[i] = b.y;
    });
    // a faint trail behind a fast ball
    this.ghosts.forEach((g, j) => {
      const p = trail[j]?.[0];
      if (!p || !balls[0]) {
        g.visible = false;
        return;
      }
      g.visible = true;
      g.position.set(p.x, p.y, -0.002 * (j + 1));
      g.scale.setScalar(r * (1 - 0.1 * (j + 1)));
      g.material.opacity = 0.22 * (1 - j / this.ghosts.length);
    });

    // the edge glow
    const glow = latest?.screen.glow ?? null;
    const pulse = 0.16 + 0.08 * Math.sin(time * 3.8);
    const ease = (m: O3, on: boolean) => (m.opacity += ((on ? pulse : 0) - m.opacity) * Math.min(1, dt * 6));
    ease(this.glowL.material, glow === 'LEFT');
    ease(this.glowR.material, glow === 'RIGHT');

    // the room breathes
    this.backdrop.material.uniforms.time.value = time;
    this.dust.rotation.y = Math.sin(time * 0.05) * 0.08;
    this.dust.position.x = Math.sin(time * 0.07) * 0.03;
    this.sparks.update(dt);

    this.composer.render(dt);
  }
}
