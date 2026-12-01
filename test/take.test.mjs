// The take's guard rails, against a headless page: quiet cursor start, setValue on a slider, the
// analog-control warning. No screen capture involved.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '../engine/node_modules/playwright/index.mjs';
import { Take, START_CLEARANCE } from '../engine/lib/take.mjs';

const HTML = `<!doctype html><html><body style="margin:0;font:16px sans-serif">
<header style="height:80px;display:flex;gap:20px;align-items:center;padding:0 20px">
  <a href="https://example.com/a" style="display:inline-block;width:300px;height:40px">A link</a>
  <button style="width:300px;height:40px">A button</button>
</header>
<div style="padding:20px">
  <label>Radius <input id="num" type="number" value="4" style="width:80px"></label>
  <input id="range" type="range" min="0" max="100" step="1" value="4" style="width:400px">
  <label>Name <input id="name" type="text"></label>
</div>
<style>#row #act { opacity: 0; transition: opacity .1s } #row:hover #act { opacity: 1 }</style>
<div id="row" style="position:absolute;left:600px;top:400px;width:400px;height:60px;background:#eee">A note
  <button id="act" style="position:absolute;right:10px;top:18px;width:24px;height:24px" onclick="this.dataset.clicked=1">+</button>
</div>
<script>
  const n = document.getElementById('num'), r = document.getElementById('range');
  r.addEventListener('input', () => (n.value = r.value));
  n.addEventListener('input', () => (r.value = n.value));
</script>
</body></html>`;

let browser;
let take;
before(async () => {
	browser = await chromium.launch();
	const viewport = { width: 1200, height: 700 };
	const page = await browser.newPage({ viewport });
	await page.setContent(HTML);
	take = new Take({ seed: 5, viewport });
	take.page = page;
	take._guardKeyboard();
});
after(() => browser?.close());

test('probe tells links, controls and quiet space apart', async () => {
	const [link, button, quiet] = await take.probe([[100, 40], [500, 40], [900, 500]]);
	assert.equal(link.kind, 'link');
	assert.equal(button.kind, 'interactive');
	assert.equal(quiet.kind, 'quiet');
});

test('the cursor starts on a quiet point, clear of the first target', async () => {
	await take.placeStart();
	assert.equal(take.cursorStart.how, 'random');
	const [k] = await take.probe([take.pos]);
	assert.equal(k.kind, 'quiet');
	// The first move goes somewhere near the start: the start moves away from it.
	const target = [take.pos[0] + 40, take.pos[1] + 20];
	await take._settleStart(target);
	assert.ok(Math.hypot(target[0] - take.pos[0], target[1] - take.pos[1]) >= START_CLEARANCE);
	const [k2] = await take.probe([take.pos]);
	assert.equal(k2.kind, 'quiet');
	assert.deepEqual([take.track[0].x, take.track[0].y], take.pos, 'the recorded start moved too');
});

test('setValue drags the slider to the value', async () => {
	await take.setValue(take.page.locator('#num'), 37);
	assert.equal(await take.page.locator('#range').inputValue(), '37');
	assert.ok(take.markers.some(([, l]) => l === 'drag'), 'it dragged');
	assert.equal(take.warnings.length, 0, JSON.stringify(take.warnings));
});

test('setValue types when there is no analog control, and presses no Tab', async () => {
	await take.setValue(take.page.locator('#name'), 'Mia');
	assert.equal(await take.page.locator('#name').inputValue(), 'Mia');
});

test('typing into a number field that has a slider is flagged', async () => {
	await take.page.locator('#num').focus();
	await take.type('12', { cps: 40 });
	assert.ok(take.warnings.some(([, code]) => code === 'analog'));
});

test('Tab straight after typing is flagged', async () => {
	await take.page.locator('#name').focus();
	await take.type('x', { cps: 40 });
	await take.page.keyboard.press('Tab');
	assert.ok(take.warnings.some(([, code]) => code === 'tab-after-type'));
});

test('typing in one go, outside take.type(), is flagged', async () => {
	await take.page.keyboard.type('pasted text');
	assert.ok(take.warnings.some(([, code]) => code === 'instant-type'));
});

test('a control hidden until hover is flagged, and clicked like any other', async () => {
	take.pos = [100, 650];
	await take.page.mouse.move(100, 650);
	const before = take.hoverReveals.length;
	await take.click(take.page.locator('#act'));
	assert.equal(take.hoverReveals.length, before + 1);
	assert.equal(await take.page.locator('#act').getAttribute('data-clicked'), '1');
});

test('a visible control is not flagged', async () => {
	const before = take.hoverReveals.length;
	await take.click(take.page.locator('header button'));
	assert.equal(take.hoverReveals.length, before);
});
