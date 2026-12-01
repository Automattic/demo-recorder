// Renders the cursor sprites the encode composites onto every frame: node tools/render-cursor.mjs
// Same drawing as lib/cursor.js, at 2x. The hotspot (arrow tip) sits at HOTSPOT px in each sprite.
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 120, height: 120 }, deviceScaleFactor: 2 });
await p.setContent('<html><body style="margin:0;background:transparent"></body></html>');
await p.addScriptTag({ path: path.join(HERE, '../lib/cursor.js') });
await p.evaluate(() => window.__demoCursor.set(20, 20));
const clip = { x: 0, y: 0, width: 60, height: 60 };
await p.screenshot({ path: path.join(HERE, '../assets/cursor.png'), clip, omitBackground: true });
await p.evaluate(() => window.__demoCursor.press(true));
await p.waitForTimeout(200);
await p.screenshot({ path: path.join(HERE, '../assets/cursor-pressed.png'), clip, omitBackground: true });
await b.close();
console.log('hotspot at 40,40 px in 120x120 sprites');
