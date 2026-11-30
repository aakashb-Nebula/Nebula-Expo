// Render the ECI mascot (RobotExpressive.glb, CC0 Tomás Laulhé) to transparent PNG sprites for the canvas film.
// usage: node scripts/render_mascot.cjs [outDir]   (needs `npm run dev` on :5173; three is a devDependency)
// The film only draws the PNGs in public/eci/mascot/; it never loads three.js at runtime.
const fs = require('fs');
const path = require('path');
const puppeteer = require('../node_modules/puppeteer-core');

const chromePath = process.env.CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const outDir = process.argv[2] || path.join(__dirname, '..', 'public', 'eci', 'mascot');
const HEIGHT = Number(process.env.HEIGHT || 512);

// name -> clip, fraction of the clip, optional head offset (rx, ry, rz radians)
const POSES = {
  idle: { clip: 'Idle', frac: 0.3 },
  wave: { clip: 'Wave', frac: 0.42 },
  thumbsup: { clip: 'ThumbsUp', frac: 0.55 },
  yes: { clip: 'Yes', frac: 0.35 },
  thinking: { clip: 'Idle', frac: 0.3, head: [-0.28, 0.25, 0.22] },
  point: { clip: 'Punch', frac: 0.42 },
  walking: { clip: 'Walking', frac: 0.25 },
  cheer: { clip: 'Jump', frac: 0.45 },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: chromePath, headless: 'new', args: ['--no-sandbox', '--use-gl=angle'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE:', m.text()));
  await page.goto('http://localhost:5173/mascot-render.html', { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window.__MASCOT__', { timeout: 30000 });
  const clips = await page.evaluate(() => window.__MASCOT__.load());
  console.log('clips:', clips.join(' '));
  for (const [name, p] of Object.entries(POSES)) {
    const res = await page.evaluate((pp) => window.__MASCOT__.pose(pp), { ...p, height: HEIGHT });
    const file = path.join(outDir, `${name}.png`);
    fs.writeFileSync(file, Buffer.from(res.png.split(',')[1], 'base64'));
    console.log(`  ${file}  ${res.w}x${res.h}${res.clipped ? '  (TOUCHES FRAME EDGE)' : ''}`);
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
