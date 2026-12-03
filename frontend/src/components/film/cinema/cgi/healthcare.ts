/**
 * Healthcare / hospitals: Reception · Wards · Diagnostics · Pharmacy (a cutaway of one hospital floor).
 * From the sector's own records (appointments and front desk, clinical records, patient administration and billing):
 *   Reception    a curved front desk with screens, a check-in kiosk, waiting seating, the queue display.
 *   Wards        adjustable beds with side rails, patient monitors drawing a live ECG, IV stands, privacy screens.
 *   Diagnostics  a CT scanner: the couch carries the patient into the gantry, the scan ring turns; the control room.
 *   Pharmacy     stocked shelving, an automated dispensing cabinet whose picker selects a pack, the counter.
 * A patient's record travels the clinical path (desk → ward → scan → pharmacy) as a light along the floor.
 */
import { THREE, type O3, box, cyl, rod, group, paint, metal, glass, glow, blob, pad, screen, many, mx, sphere, torus, extrude, cycle, ease, clamp01, accentGlow, accentPaint, speckle } from './kit';
import { C } from './parts';
import { ZX } from './machining';
import type { CgiScene } from './engine';

const WHITE = 0xf1f3f4;
const GREY = 0x8c979d;

/** an adjustable hospital bed (head at -z), backrest raised */
function bed(p: O3, x: number, z: number, blanket: number) {
  const g = group(p, x, 0, z);
  const frame = paint(0x5d676d, 0.45, 0.4);
  const white = paint(WHITE, 0.32, 0.05);
  box(g, 1.0, 0.16, 2.15, frame, 0, 0.42, 0, 0.04);
  for (const [a, b] of [[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]] as [number, number][]) {
    rod(g, [a, 0.12, b], [a, 0.42, b], 0.03, metal(0xb9c1c7, 0.3));
    cyl(g, 0.07, 0.05, paint(0x22272a, 0.6, 0.1), a, 0.0, b, 'x', 16);
  }
  box(g, 0.94, 0.16, 1.32, paint(0xc7d3d8, 0.7, 0), 0, 0.58, 0.38, 0.06); // mattress, legs section
  const back = group(g, 0, 0.62, -0.28);
  back.rotation.x = 0.55;
  box(back, 0.94, 0.16, 0.85, paint(0xc7d3d8, 0.7, 0), 0, -0.04, -0.42, 0.06);
  box(back, 0.6, 0.12, 0.32, paint(0xf4f6f7, 0.75, 0), 0, 0.12, -0.6, 0.06); // pillow
  box(g, 0.98, 0.08, 1.2, paint(blanket, 0.78, 0), 0, 0.73, 0.42, 0.04); // blanket
  box(g, 1.04, 0.7, 0.08, white, 0, 0.45, -1.1, 0.04); // headboard
  box(g, 1.04, 0.55, 0.08, white, 0, 0.45, 1.1, 0.04); // footboard
  for (const s of [-1, 1]) {
    box(g, 0.04, 0.22, 0.8, paint(0xdfe4e6, 0.35, 0.1), s * 0.52, 0.72, -0.4, 0.02); // side rails
    box(g, 0.04, 0.22, 0.6, paint(0xdfe4e6, 0.35, 0.1), s * 0.52, 0.66, 0.55, 0.02);
  }
  blob(g, 1.6, 2.8, 0, 0, 0.45);
  return g;
}

/** a patient monitor on a wall arm: ECG trace, heart rate, SpO2 */
function monitor(p: O3, x: number, y: number, z: number, ry: number, phase: number) {
  const g = group(p, x, y, z, ry);
  box(g, 0.78, 0.58, 0.12, paint(0xe7ebee, 0.35, 0.05), 0, 0, 0, 0.04);
  const scr = screen(256, 180, (c, t) => {
    c.fillStyle = '#071015';
    c.fillRect(0, 0, 256, 180);
    c.strokeStyle = '#3fe08a';
    c.lineWidth = 2.5;
    c.beginPath();
    const head = ((t + phase) * 90) % 190;
    for (let x = 0; x < 190; x++) {
      const k = ((x + 400) % 64) / 64;
      const beat = k > 0.42 && k < 0.5 ? (k < 0.46 ? -60 * (k - 0.42) / 0.04 : -60 + 90 * (k - 0.46) / 0.04) : k > 0.5 && k < 0.54 ? 30 - 30 * (k - 0.5) / 0.04 : k > 0.66 && k < 0.78 ? -8 * Math.sin(((k - 0.66) / 0.12) * Math.PI) : 0;
      const gap = x > head && x < head + 14;
      if (gap) continue;
      const yy = 62 + beat;
      if (x === 0 || x === Math.ceil(head + 14)) c.moveTo(10 + x, yy);
      else c.lineTo(10 + x, yy);
    }
    c.stroke();
    c.strokeStyle = '#5fc9e0';
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 0; x < 190; x++) c.lineTo(10 + x, 132 + 10 * Math.sin((x / 190) * Math.PI * 6 + (t + phase) * 3));
    c.stroke();
    c.fillStyle = '#3fe08a';
    c.font = 'bold 30px sans-serif';
    c.fillText('72', 206, 70);
    c.fillStyle = '#5fc9e0';
    c.font = 'bold 24px sans-serif';
    c.fillText('98', 210, 140);
  }, 15);
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.48), scr.mat);
  sm.position.set(0, 0.29, 0.065);
  g.add(sm);
  rod(g, [0, 0.29, -0.06], [0, 0.29, -0.5], 0.03, metal(0xb9c1c7, 0.3));
  return scr;
}

/** an IV stand: star base on castors, pole, a fluid bag and line */
function ivStand(p: O3, x: number, z: number) {
  const g = group(p, x, 0, z);
  const m = metal(0xc8ced2, 0.22);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    rod(g, [0, 0.12, 0], [Math.cos(a) * 0.35, 0.07, Math.sin(a) * 0.35], 0.02, m, 6);
    sphere(g, 0.04, paint(0x22272a, 0.6), Math.cos(a) * 0.35, 0.04, Math.sin(a) * 0.35);
  }
  rod(g, [0, 0.1, 0], [0, 2.1, 0], 0.02, m);
  rod(g, [-0.18, 2.05, 0], [0.18, 2.05, 0], 0.012, m, 6);
  const bag = box(g, 0.16, 0.3, 0.05, new THREE.MeshPhysicalMaterial({ color: 0xe9f3f7, roughness: 0.15, transmission: 0, transparent: true, opacity: 0.7, clearcoat: 1 }), 0.15, 1.72, 0, 0.03);
  bag.castShadow = false;
  rod(g, [0.15, 1.72, 0], [0.28, 0.9, 0.2], 0.006, paint(0xdfe9ee, 0.3), 4);
}

/** a three-panel privacy screen */
function privacy(p: O3, x: number, z: number, ry: number) {
  const g = group(p, x, 0, z, ry);
  const fab = paint(0x9fc7c9, 0.85, 0, { side: THREE.DoubleSide });
  [-0.62, 0, 0.62].forEach((dx, i) => {
    const pn = group(g, dx, 0, 0, (i - 1) * 0.35);
    box(pn, 0.58, 1.55, 0.02, fab, 0, 0.18, 0);
    for (const s of [-1, 1]) rod(pn, [s * 0.3, 0, 0], [s * 0.3, 1.78, 0], 0.015, metal(0xc8ced2, 0.25), 6);
  });
}

/** a CT scanner: gantry ring with its bore, the patient couch (slides on .top) */
function ctScanner(p: O3, x: number, z: number) {
  const g = group(p, x, 0, z);
  const white = paint(WHITE, 0.26, 0.05);
  const gantry = group(g, 0, 0, 0);
  const shape = () => {
    const s = new THREE.Shape();
    const w = 1.5, h0 = 0.0, h1 = 3.0, r = 0.5;
    s.moveTo(-w + r, h0);
    s.lineTo(w - r, h0);
    s.quadraticCurveTo(w, h0, w, h0 + r);
    s.lineTo(w, h1 - r * 1.6);
    s.quadraticCurveTo(w, h1, w - r * 1.6, h1);
    s.lineTo(-w + r * 1.6, h1);
    s.quadraticCurveTo(-w, h1, -w, h1 - r * 1.6);
    s.lineTo(-w, h0 + r);
    s.quadraticCurveTo(-w, h0, -w + r, h0);
    const hole = new THREE.Path();
    hole.absarc(0, 1.62, 0.72, 0, Math.PI * 2, true);
    s.holes.push(hole);
    return s;
  };
  extrude(gantry, 'ctgantry', shape, 1.0, white, 0.08);
  const ringLight = torus(gantry, 0.76, 0.035, accentGlow(), 0, 1.62, 0.6, 'z');
  void ringLight;
  torus(gantry, 0.8, 0.05, paint(0xc5cdd1, 0.3, 0.2), 0, 1.62, -0.58, 'z');
  box(gantry, 0.6, 0.18, 0.04, paint(0x22272a, 0.4, 0.3), 0.9, 2.55, 0.62, 0.02);
  // the scan fan turning inside the bore while the couch is in
  const fan = group(gantry, 0, 1.62, 0);
  const fanM = new THREE.MeshBasicMaterial({ color: 0x9be7ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const fanMesh = new THREE.Mesh(new THREE.CircleGeometry(0.7, 32, -0.25, 0.5), fanM);
  fan.add(fanMesh);
  // couch: pedestal and the sliding top (into the bore along -z)
  const couch = group(g, 0, 0, 2.6);
  box(couch, 0.55, 0.75, 1.6, white, 0, 0, 0.2, 0.08);
  box(couch, 0.75, 0.08, 1.9, paint(0xd8dee1, 0.3, 0.1), 0, 0.75, 0.2, 0.03);
  const top = group(couch, 0, 0.85, 0);
  box(top, 0.6, 0.1, 2.6, paint(0x2a3034, 0.4, 0.2), 0, 0, 0, 0.05);
  box(top, 0.56, 0.08, 2.2, paint(0xdfe9ee, 0.7, 0), 0, 0.1, 0.1, 0.04);
  box(top, 0.4, 0.1, 0.3, paint(0xf4f6f7, 0.75, 0), 0, 0.16, -0.9, 0.05);
  blob(g, 3.4, 5.2, 0, 1.2, 0.5);
  return { g, top, fan };
}

export function buildHealthcare(): CgiScene {
  const root = group(null);
  const zones = [0, 1, 2, 3].map(() => group(root));
  const floorM = new THREE.MeshStandardMaterial({ map: speckle('#3f4b52', 0.06, 4, 4, 9), roughness: 0.34, metalness: 0.04 });
  zones.forEach((z: O3, i: number) => pad(z, 12.6, 12, ZX[i], -1, floorM));
  // glass partitions along the back of each area (a cutaway: no ceiling, no front walls)
  const frost = new THREE.MeshPhysicalMaterial({ color: 0xdbe9ef, roughness: 0.35, metalness: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
  zones.forEach((z: O3, i: number) => {
    const pane = box(z, 12.2, 2.7, 0.06, frost, ZX[i], 0, -6.6);
    pane.castShadow = false;
    box(z, 12.2, 0.08, 0.1, paint(0xd8dee1, 0.3, 0.2), ZX[i], 2.7, -6.6);
    box(z, 12.2, 0.5, 0.02, paint(0xffffff, 0.6, 0, { transparent: true, opacity: 0.25 }), ZX[i], 0.95, -6.56);
  });

  // --- reception
  const z0 = zones[0];
  const desk = group(z0, ZX[0] + 0.8, 0, -1.6);
  const arc = (r0: number, r1: number) => () => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, Math.PI * 0.12, Math.PI * 0.88, false);
    s.absarc(0, 0, r0, Math.PI * 0.88, Math.PI * 0.12, true);
    return s;
  };
  const front = extrude(desk, 'deskfront', arc(2.0, 2.3), 1.05, paint(WHITE, 0.3, 0.05), 0.02);
  front.rotation.x = Math.PI / 2;
  front.position.y = 0.52;
  const topm = extrude(desk, 'desktop', arc(1.85, 2.45), 0.06, paint(0xdfe4e6, 0.22, 0.05), 0.02);
  topm.rotation.x = Math.PI / 2;
  topm.position.y = 1.08;
  const stripe = extrude(desk, 'deskstripe', arc(2.31, 2.33), 0.06, accentGlow(), 0);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = 0.22;
  for (const a of [0.36, 0.64]) {
    const ang = Math.PI * a;
    const mg = group(desk, Math.cos(ang) * 2.05, 1.14, Math.sin(ang) * 2.05);
    mg.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
    box(mg, 0.62, 0.4, 0.04, paint(0x22272a, 0.35, 0.3), 0, 0.18, 0, 0.02);
    rod(mg, [0, 0, 0], [0, 0.2, 0], 0.02, metal(0xb9c1c7));
  }
  // waiting seating: two beams of four seats
  const seatM = paint(0x5f8f9a, 0.6, 0.05);
  const seats: O3[] = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) seats.push(mx(ZX[0] - 3.6 + i * 0.62, 0.48, 2.0 + r * 1.5));
  many(z0, new THREE.BoxGeometry(0.54, 0.08, 0.5), seatM, seats);
  many(z0, new THREE.BoxGeometry(0.54, 0.55, 0.06).translate(0, 0.3, 0.24), seatM, seats);
  for (let r = 0; r < 2; r++) {
    box(z0, 2.6, 0.08, 0.1, metal(0xb9c1c7, 0.3), ZX[0] - 2.67, 0.4, 2.0 + r * 1.5);
    for (const dx of [-1.1, 1.1]) box(z0, 0.06, 0.5, 0.4, metal(0xb9c1c7, 0.3), ZX[0] - 2.67 + dx, 0, 2.0 + r * 1.5);
  }
  // check-in kiosk and the queue display
  const kiosk = group(z0, ZX[0] + 4.2, 0, 1.6, -0.5);
  box(kiosk, 0.55, 1.5, 0.4, paint(WHITE, 0.3, 0.05), 0, 0, 0, 0.08);
  const ks = group(kiosk, 0, 1.25, 0.18);
  ks.rotation.x = -0.35;
  box(ks, 0.48, 0.36, 0.03, glow(0x5fc9c0, 0.8), 0, 0, 0, 0.01);
  const qd = screen(320, 120, (c, t) => {
    c.fillStyle = '#0a1418';
    c.fillRect(0, 0, 320, 120);
    c.fillStyle = '#9fb3bd';
    c.font = 'bold 18px sans-serif';
    c.fillText('NOW SERVING', 16, 32);
    const n = 41 + Math.floor(t / 4);
    c.fillStyle = '#5fe0c8';
    c.font = 'bold 44px sans-serif';
    c.fillText(`A-${n}`, 16, 92);
    c.fillStyle = 'rgba(159,179,189,0.7)';
    c.font = '18px sans-serif';
    c.fillText(`Counter ${1 + (n % 3)}`, 180, 92);
  }, 2);
  const qg = group(z0, ZX[0] - 1.6, 2.1, -6.5);
  box(qg, 2.2, 0.85, 0.08, paint(0x22272a, 0.35, 0.3), 0, 0, 0, 0.03);
  const qm = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.75), qd.mat);
  qm.position.set(0, 0.425, 0.05);
  qg.add(qm);

  // --- wards: two bays
  const z1 = zones[1];
  const mons: { update(t: number): void }[] = [];
  [-3.9, -0.6, 2.7].forEach((dx, i) => {
    const bx = ZX[1] + dx;
    bed(z1, bx, -3.8 + 0.0, [0xb7d3c8, 0x9fc7c9, 0xc9c3d8][i]);
    box(z1, 2.6, 2.3, 0.1, paint(0xe7ebee, 0.5, 0.02), bx, 0, -5.6, 0.03); // bed-head wall panel
    box(z1, 2.3, 0.1, 0.12, accentGlow(), bx, 1.75, -5.52);
    mons.push(monitor(z1, bx + 0.95, 1.5, -5.1, 0, i * 0.37));
    if (i !== 1) ivStand(z1, bx - 0.85, -3.2);
    box(z1, 0.5, 0.75, 0.45, paint(WHITE, 0.4, 0.05), bx + 0.95, 0, -4.6, 0.04); // bedside cabinet
  });
  privacy(z1, ZX[1] - 2.25, -3.6, Math.PI / 2);
  privacy(z1, ZX[1] + 1.05, -3.6, Math.PI / 2);
  // the nurses' station: a counter with the ward's record screens
  const ns = group(z1, ZX[1] - 1.2, 0, 1.6);
  box(ns, 3.6, 1.05, 0.7, paint(WHITE, 0.3, 0.05), 0, 0, 0, 0.04);
  box(ns, 3.8, 0.05, 0.9, paint(0xdfe4e6, 0.22, 0.05), 0, 1.05, 0, 0.02);
  box(ns, 3.4, 0.05, 0.02, accentGlow(), 0, 0.3, 0.36);
  const rec = screen(200, 120, (c, t) => {
    c.fillStyle = '#0b141a';
    c.fillRect(0, 0, 200, 120);
    c.fillStyle = '#9fb3bd';
    c.font = 'bold 13px sans-serif';
    c.fillText('WARD 3B  ·  BEDS', 10, 20);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i === Math.floor(t / 3) % 3 ? '#5fe0c8' : 'rgba(159,179,189,0.45)';
      c.fillRect(10, 34 + i * 26, 14, 14);
      c.fillStyle = 'rgba(159,179,189,0.6)';
      c.fillRect(32, 38 + i * 26, 120 - i * 22, 6);
    }
  }, 2);
  [-0.9, 0.5].forEach((dx) => {
    const mg = group(ns, dx, 1.1, -0.15);
    box(mg, 0.62, 0.4, 0.04, paint(0x22272a, 0.35, 0.3), 0, 0.18, 0, 0.02);
    rod(mg, [0, 0, 0], [0, 0.2, 0], 0.02, metal(0xb9c1c7));
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.34), rec.mat);
    sm.position.set(0, 0.38, 0.03);
    mg.add(sm);
  });
  // a ward trolley
  const trolley = group(z1, ZX[1] + 3.9, 0, 1.4);
  box(trolley, 0.9, 0.9, 0.55, paint(WHITE, 0.35, 0.05), 0, 0.1, 0, 0.04);
  for (let i = 0; i < 4; i++) box(trolley, 0.84, 0.02, 0.02, accentPaint(), 0, 0.3 + i * 0.18, 0.28);

  // --- diagnostics: CT room, control desk behind a glass screen
  const z2 = zones[2];
  const ct = ctScanner(z2, ZX[2] - 1.4, -3.4);
  const ctrl = group(z2, ZX[2] + 3.5, 0, -2.2);
  const lead = box(ctrl, 0.08, 2.4, 3.6, glass(0xbcd6e4, 0.3), -1.0, 0, 0);
  lead.castShadow = false;
  box(ctrl, 1.2, 0.8, 2.6, paint(0xdfe4e6, 0.4, 0.05), 0.0, 0, 0, 0.04);
  const slice = screen(200, 150, (c, t) => {
    c.fillStyle = '#050a0d';
    c.fillRect(0, 0, 200, 150);
    const k = cycle(t, 10);
    const g = c.createRadialGradient(100, 75, 6, 100, 75, 62);
    g.addColorStop(0, '#9aa4a8');
    g.addColorStop(0.75, '#6f7a7f');
    g.addColorStop(1, '#2b3236');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(100, 75, 70, 58, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#d7dde0';
    c.beginPath();
    c.ellipse(100, 75, 70, 58, 0, 0, Math.PI * 2);
    c.lineWidth = 5;
    c.strokeStyle = '#d7dde0';
    c.stroke();
    c.fillStyle = '#3b4246';
    c.beginPath();
    c.ellipse(78, 72, 16, 22 + 4 * Math.sin(k * 6), 0, 0, Math.PI * 2);
    c.ellipse(122, 72, 16, 22 + 4 * Math.cos(k * 6), 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#5fe0c8';
    c.fillRect(0, 140, 200 * k, 4);
  }, 6);
  const us = group(z2, ZX[2] - 3.6, 0, 1.4, 0.4);
  box(us, 0.7, 0.12, 0.8, paint(0x5d676d, 0.45, 0.4), 0, 0.08, 0, 0.04);
  for (const [a, b] of [[-0.3, -0.35], [0.3, -0.35], [-0.3, 0.35], [0.3, 0.35]] as [number, number][]) cyl(us, 0.05, 0.05, paint(0x22272a, 0.6), a, 0.0, b, 'x', 12);
  box(us, 0.5, 0.75, 0.5, paint(WHITE, 0.3, 0.05), 0, 0.2, 0, 0.08);
  const usTop = group(us, 0, 0.95, 0.05);
  usTop.rotation.x = -0.25;
  box(usTop, 0.7, 0.08, 0.5, paint(0xdfe4e6, 0.3, 0.05), 0, 0, 0, 0.03);
  rod(us, [0, 1.0, -0.2], [0, 1.45, -0.2], 0.025, metal(0xb9c1c7));
  const usScr = group(us, 0, 1.45, -0.2);
  box(usScr, 0.6, 0.42, 0.04, paint(0x22272a, 0.35, 0.3), 0, 0, 0, 0.02);
  box(usScr, 0.54, 0.34, 0.01, glow(0x2f4f5f, 0.9), 0, 0.04, 0.025);
  cyl(us, 0.03, 0.12, paint(0xdfe4e6, 0.3), 0.3, 1.0, 0.15);
  [-0.6, 0.6].forEach((dz) => {
    const mg = group(ctrl, 0.1, 0.8, dz, -Math.PI / 2);
    box(mg, 0.9, 0.56, 0.05, paint(0x22272a, 0.35, 0.3), 0, 0.05, 0, 0.02);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.5), slice.mat);
    sm.position.set(0, 0.33, 0.03);
    mg.add(sm);
  });

  // --- pharmacy: stocked shelving (instanced packs), the dispensing cabinet, the counter
  const z3 = zones[3];
  const shelfM = paint(0xe7ebee, 0.45, 0.05);
  const packs: O3[][] = [[], [], []];
  for (let u = 0; u < 3; u++) {
    const sx = ZX[3] - 4.4 + u * 2.3;
    box(z3, 2.2, 2.6, 0.5, shelfM, sx, 0, -5.9, 0.02);
    for (let l = 0; l < 5; l++) {
      box(z3, 2.1, 0.03, 0.46, shelfM, sx, 0.4 + l * 0.48, -5.62);
      for (let k = 0; k < 9; k++) packs[(k + l + u) % 3].push(mx(sx - 0.92 + k * 0.23, 0.43 + l * 0.48, -5.55, 0, [1, 0.7 + ((k * 7 + l) % 4) * 0.12, 1]));
    }
  }
  [0xf4f6f7, 0x9fc7e0, 0xb7dcc8].forEach((c, i) => many(z3, new THREE.BoxGeometry(0.18, 0.3, 0.26).translate(0, 0.15, 0), paint(c, 0.6, 0), packs[i]));
  const adc = group(z3, ZX[3] + 3.6, 0, -4.2);
  box(adc, 2.0, 2.7, 1.2, paint(WHITE, 0.3, 0.05), 0, 0, 0, 0.08);
  const win = box(adc, 1.7, 1.6, 0.04, glass(0xbcd6e4, 0.35), 0, 0.8, 0.61);
  win.castShadow = false;
  box(adc, 1.8, 0.06, 0.04, accentGlow(), 0, 2.5, 0.62);
  for (let l = 0; l < 4; l++) for (let k = 0; k < 6; k++) box(adc, 0.2, 0.26, 0.3, paint([0xf4f6f7, 0x9fc7e0, 0xb7dcc8][(k + l) % 3], 0.6, 0), -0.7 + k * 0.28, 0.9 + l * 0.38, 0.2);
  const picker = group(adc, 0, 1.0, 0.48);
  box(picker, 0.24, 0.16, 0.16, metal(0x8e979d, 0.3), 0, 0, 0, 0.02);
  cyl(picker, 0.03, 0.12, paint(0x22272a, 0.4), 0, -0.1, 0.0);
  const counter = group(z3, ZX[3] - 1.0, 0, 0.6);
  box(counter, 4.2, 1.05, 0.8, paint(WHITE, 0.3, 0.05), 0, 0, 0, 0.04);
  box(counter, 4.4, 0.06, 1.0, paint(0xdfe4e6, 0.22, 0.05), 0, 1.05, 0, 0.02);
  box(counter, 4.0, 0.05, 0.02, accentGlow(), 0, 0.3, 0.41);
  const cs = group(counter, 1.2, 1.11, -0.1);
  box(cs, 0.6, 0.38, 0.04, paint(0x22272a, 0.35, 0.3), 0, 0.12, 0, 0.02);
  box(counter, 0.3, 0.12, 0.22, paint(0x9fc7e0, 0.6, 0), -0.6, 1.11, 0.1, 0.02);
  const mt = group(z3, ZX[3] + 3.2, 0, 2.2, -0.3);
  box(mt, 1.0, 0.95, 0.6, paint(WHITE, 0.32, 0.05), 0, 0.12, 0, 0.05);
  for (let i = 0; i < 5; i++) box(mt, 0.94, 0.02, 0.02, [accentPaint(), paint(0x9fc7e0, 0.5)][i % 2], 0, 0.28 + i * 0.16, 0.31);
  for (const [a, b] of [[-0.42, -0.24], [0.42, -0.24], [-0.42, 0.24], [0.42, 0.24]] as [number, number][]) cyl(mt, 0.06, 0.05, paint(0x22272a, 0.6), a, 0.0, b, 'x', 12);
  rod(mt, [-0.55, 0.9, -0.25], [-0.55, 0.9, 0.25], 0.025, metal(0xb9c1c7));

  // --- the patient's record along the clinical path (desk → ward → CT → pharmacy)
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(ZX[0] + 0.8, 0.04, -0.4),
    new THREE.Vector3(ZX[0] + 4.5, 0.04, -1.0),
    new THREE.Vector3(ZX[1] - 3.9, 0.04, -2.2),
    new THREE.Vector3(ZX[1] - 1.2, 0.04, 0.6),
    new THREE.Vector3(ZX[1] + 2.7, 0.04, -2.2),
    new THREE.Vector3(ZX[2] - 1.4, 0.04, 0.6),
    new THREE.Vector3(ZX[2] + 3.0, 0.04, 0.4),
    new THREE.Vector3(ZX[3] - 1.0, 0.04, 1.4),
  ]);
  const trail = new THREE.Mesh(new THREE.TubeGeometry(path, 200, 0.035, 6), accentGlow());
  zones[3].add(trail); // the whole path appears once every area stands
  const packet = group(zones[0]);
  box(packet, 0.5, 0.04, 0.36, glow(0xffd36a, 2.2), 0, 0, 0, 0.02);
  const halo = new THREE.PointLight(0xffd36a, 3, 3, 2);
  halo.position.y = 0.4;
  packet.add(halo);

  zones.forEach((z: O3) => (z.userData.h = 6));
  return {
    root,
    zones,
    anchors: [[ZX[0] + 0.8, 0, -1.6], [ZX[1] - 0.6, 0, -3.8], [ZX[2] - 1.4, 0, -3.4], [ZX[3], 0, -5.0]],
    labelH: [8.5, 8.5, 8.5, 8.5],
    update(t: number) {
      qd.update(t);
      rec.update(t);
      mons.forEach((m) => m.update(t));
      slice.update(t);
      // CT: the couch slides in, the scan ring turns, the couch returns
      const c = cycle(t, 14);
      const inn = ease(clamp01((c - 0.05) / 0.2)) - ease(clamp01((c - 0.75) / 0.2));
      ct.top.position.z = -2.4 * inn;
      ct.fan.visible = inn > 0.95;
      ct.fan.rotation.z = t * 6;
      // dispensing: the picker travels to a pack and returns to the chute
      const d = cycle(t, 6);
      const go = ease(clamp01(d / 0.35)) - ease(clamp01((d - 0.55) / 0.35));
      picker.position.set(-0.7 + 1.4 * ((Math.floor(t / 6) % 5) / 4) * go, 1.0 + 0.95 * go, 0.48);
      // the record: one journey along the path, then it rests at the pharmacy
      const k = clamp01((t - 0.6) / 4.2);
      packet.position.copy(path.getPointAt(ease(k)));
      packet.position.y = 0.12 + 0.05 * Math.sin(t * 3);
    },
  };
}

void C;
void GREY;
