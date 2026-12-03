// Contact sheets for director films, rendered by the real renderer in headless Chrome.
// usage: node scripts/film_stills.cjs <outDir> <slug> [slug ...]   (needs `npm run dev` on :5173)
// env: FRACS=0.1,0.5 (explicit points, fractions of each scene), PER_SCENE=3 (frames per scene at 25/55/90 % of the scene), COLS=3, SCENES=1,4,7 (subset, 1-based)
const fs = require('fs');
const path = require('path');
const puppeteer = require('../node_modules/puppeteer-core');

const chromePath = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const [outDir, ...slugs] = process.argv.slice(2);
if (!outDir || !slugs.length) {
  console.error('usage: node scripts/film_stills.cjs <outDir> <slug> [slug ...]');
  process.exit(1);
}
const PER = Number(process.env.PER_SCENE || 3);
const COLS = Number(process.env.COLS || 3);
const ONLY = (process.env.SCENES || '').split(',').filter(Boolean).map(Number);
const FRACS = process.env.FRACS ? process.env.FRACS.split(',').map(Number) : PER === 1 ? [0.6] : PER === 2 ? [0.3, 0.8] : PER === 4 ? [0.12, 0.35, 0.6, 0.92] : [0.25, 0.55, 0.9];

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: chromePath, headless: 'new', args: ['--no-sandbox', '--use-gl=angle'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE:', m.text()));
  await page.goto('http://localhost:5173/film-lab.html?headless=1', { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window.__FILM_LAB__', { timeout: 30000 });
  for (const slug of slugs) {
    const meta = await page.evaluate((s) => window.__FILM_LAB__.load(s), slug);
    console.log(`${slug}: ${meta.name} [${meta.level}/${meta.world}] logo=${meta.logo} brand=${meta.brand} scenes=${meta.scenes.length}`);
    const entries = [];
    meta.scenes.forEach((sc) => {
      if (ONLY.length && !ONLY.includes(sc.i + 1)) return;
      FRACS.forEach((f) => entries.push([sc.i, Math.round(sc.D * f * 10) / 10]));
    });
    const per = COLS * 3;
    for (let k = 0; k < entries.length; k += per) {
      const part = entries.slice(k, k + per);
      const res = await page.evaluate((e, c) => window.__FILM_LAB__.sheet(e, c, 640), part, COLS);
      const file = path.join(outDir, `${slug}_${String(k / per + 1).padStart(2, '0')}.png`);
      fs.writeFileSync(file, Buffer.from(res.png.split(',')[1], 'base64'));
      console.log(`  ${file}  (${res.msPerFrame} ms/frame)`);
    }
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
