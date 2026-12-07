// A whole headless take, from opening the page to the encoded clip: Chromium's own frames, the three
// stand-ins, and the page getting the real choice, file and drop. Needs no screen and no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Take } from '../engine/lib/take.mjs';
import { encodeTake, probe } from '../engine/lib/encode.mjs';

const HTML = `<!doctype html><html><body style="margin:0;font:16px sans-serif;background:#f4f2ee">
<div style="padding:40px;display:grid;gap:24px;width:420px">
  <label>Category <select id="cat"><option>Choose</option><option>Furniture</option><option>Lighting</option></select></label>
  <div><button id="pick">Attach file</button> <span id="chip">none</span><input type="file" id="file" hidden></div>
  <div id="drop" style="height:160px;border:2px dashed #999">Drop here</div>
</div>
<script>
  const $ = (id) => document.getElementById(id);
  $('pick').onclick = () => $('file').click();
  $('file').onchange = () => ($('chip').textContent = $('file').files[0].name);
  $('drop').addEventListener('dragover', (e) => (e.preventDefault(), ($('drop').dataset.over = 1)));
  $('drop').addEventListener('drop', (e) => (e.preventDefault(), ($('drop').dataset.got = e.dataTransfer.files[0].name + ':' + e.dataTransfer.files[0].size)));
</script></body></html>`;

test('a headless take: 2x frames, stand-ins drawn, the page gets the real input', { timeout: 120000 }, async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-recorder-headless-'));
	fs.writeFileSync(path.join(dir, 'page.html'), HTML);
	const file = path.join(dir, 'spec.pdf');
	fs.writeFileSync(file, '%PDF-1.4 test');
	const viewport = { width: 1296, height: 972 };
	const take = new Take({ seed: 3, viewport, capture: 'headless' });
	let meta;
	let state;
	try {
		await take.open('file://' + path.join(dir, 'page.html'));
		await take.placeStart();
		await take.startCapture(path.join(dir, 'take'));
		await take.pickOption(take.page.locator('#cat'), 'Lighting');
		await take.chooseFile(take.page.locator('#pick'), file, { others: ['notes.txt'] });
		await take.dropFile(take.page.locator('#drop'), file, { hover: 200 });
		await take.click(take.page.locator('#cat')); // a dropdown clicked directly: flagged
		await take.page.keyboard.press('Escape');
		await take.wait(400);
		meta = await take.stopCapture();
		state = await take.page.evaluate(() => ({ cat: document.getElementById('cat').value, chip: document.getElementById('chip').textContent, over: document.getElementById('drop').dataset.over, got: document.getElementById('drop').dataset.got }));
	} finally {
		await take.close();
	}
	assert.deepEqual(state, { cat: 'Lighting', chip: 'spec.pdf', over: '1', got: 'spec.pdf:13' });
	assert.equal(meta.file, 'frames.ffconcat');
	assert.ok(meta.frames.length > 0);
	assert.deepEqual(meta.overlays.map((o) => o.kind), ['menu', 'menu', 'file']);
	assert.equal(meta.standIns.length, 3);
	assert.ok(meta.warnings.some(([, code]) => code === 'native-menu'));
	const out = path.join(dir, 'clip.mp4');
	await encodeTake(meta, path.join(dir, 'take'), out);
	const info = probe(out);
	assert.equal(info.size, '2592x1944');
	assert.equal(info.fps, '60/1');
	fs.rmSync(dir, { recursive: true, force: true });
});
