// Trace a raster logo into one SVG path per ink colour.
// usage: node trace_logo.cjs <logo.png|jpg> <out.json> <#ink1> [#ink2 ...] [--bg #ffffff] [--tol 60] [--drop x0,y0,x1,y1 ...]
// Needs `potrace` and `sharp` (npm i potrace sharp in a scratch folder; run from there or set NODE_PATH).
// Each pixel goes to the nearest ink (RGB distance) if that is closer than to the background and within --tol;
// anti-aliased edges become grey levels so potrace's threshold lands on the true edge. --drop clears rectangles
// (e.g. a ™ mark). Output: { W, H, inks: [{ hex, d }] } — check it by rendering with fill-rule="evenodd".
// resolve sharp/potrace from the folder you run in (where you npm-installed them), not from the skill folder
const req = require('module').createRequire(require('path').join(process.cwd(), 'x.js'));
const sharp = req('sharp'), potrace = req('potrace'), fs = require('fs');
const args = process.argv.slice(2), src = args[0], out = args[1];
const inks = [], drops = []; let bg = '#ffffff', tol = 60;
for (let i = 2; i < args.length; i++) {
  if (args[i] === '--bg') bg = args[++i];
  else if (args[i] === '--tol') tol = +args[++i];
  else if (args[i] === '--drop') drops.push(args[++i].split(',').map(Number));
  else inks.push(args[i]);
}
if (!src || !out || !inks.length) { console.error('usage: node trace_logo.cjs <img> <out.json> <#ink> ... [--bg #fff] [--tol 60] [--drop x0,y0,x1,y1]'); process.exit(1); }
const rgb = (h) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
(async () => {
  const { data, info } = await sharp(src).flatten({ background: bg }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, B = rgb(bg), K = inks.map(rgb);
  const masks = K.map(() => Buffer.alloc(W * H, 255));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (drops.some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d)) continue;
    const i = (y * W + x) * 3, p = [data[i], data[i + 1], data[i + 2]];
    let best = -1, bd = 1e9; K.forEach((k, j) => { const d = dist(p, k); if (d < bd) { bd = d; best = j; } });
    const dbg = dist(p, B); if (bd > tol && bd > dbg * 0.6) continue;
    // coverage: 1 at the ink colour, 0 at the background, linear in between
    const cov = Math.max(0, Math.min(1, dbg / (dbg + bd)));
    masks[best][y * W + x] = Math.round(255 * (1 - cov));
  }
  const trace = (buf) => new Promise((res, rej) => {
    const t = new potrace.Potrace(); t.setParameters({ threshold: 128, turdSize: 30, optTolerance: 0.3, alphaMax: 1 });
    sharp(buf, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer().then((png) => t.loadImage(png, (e) => (e ? rej(e) : res((t.getPathTag().match(/ d="([^"]*)"/) || [])[1] || ''))));
  });
  const result = { W, H, inks: [] };
  for (let j = 0; j < K.length; j++) result.inks.push({ hex: inks[j], d: (await trace(masks[j])).replace(/(\d+\.\d)\d+/g, '$1') });
  fs.writeFileSync(out, JSON.stringify(result));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#fff"/>${result.inks.map((k) => `<path fill="${k.hex}" fill-rule="evenodd" d="${k.d}"/>`).join('')}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(out.replace(/\.json$/, '') + '-preview.png');
  console.log(`${W}x${H}`, result.inks.map((k) => `${k.hex}: ${k.d.length} chars, ${k.d.split('M').length - 1} subpaths`).join(' | '));
  console.log('preview:', out.replace(/\.json$/, '') + '-preview.png');
})();
