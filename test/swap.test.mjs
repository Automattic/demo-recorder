// The Screen Studio swap helper, against an APFS clone of a real edited project (read only: the
// test checks it's unchanged afterwards). The project isn't in the repo: set SWAP_FIXTURE to the
// reference project's .screenstudio bundle to run these; the assertions match that project.
// Skipped without it.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { swap, findMp4s, editRanges, stepShifts, nextCopyName, probeVideo } from '../editors/screen-studio/swap.mjs';
import { ffmpegBin } from '../engine/lib/ff.mjs';

const FIXTURE = process.env.SWAP_FIXTURE || '';
const have = !!FIXTURE && fs.existsSync(FIXTURE);
const digest = (dir) => execFileSync('/bin/zsh', ['-c', `cd ${JSON.stringify(dir)} && find . -type f -exec stat -f '%N %z %m' {} + | sort | shasum`], { encoding: 'utf8' });

let work;
let clipDir;
let bundle;
let fixtureBefore;
before(() => {
	if (!have) return;
	fixtureBefore = digest(FIXTURE);
	work = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-swap-'));
	clipDir = path.join(work, 'out', '02-text-gradients');
	fs.mkdirSync(clipDir, { recursive: true });
	bundle = path.join(clipDir, '02-text-gradients-studio.screenstudio');
	execFileSync('cp', ['-c', '-R', FIXTURE, bundle]);
});

const makeVideo = (file, { size = '640x360', dur = 12 } = {}) => {
	const r = spawnSync(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=60:duration=${dur}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file]);
	assert.equal(r.status, 0, String(r.stderr));
};

test('reads the edit: one MP4, zooms and trims with source times', { skip: !have }, () => {
	assert.equal(findMp4s(bundle).length, 1);
	const r = editRanges(bundle);
	assert.ok(r.some((x) => x.kind === 'zoom'));
	assert.ok(r.some((x) => x.kind === 'trim' && Math.abs(x.end - 20.4) < 0.01));
});

test('a short, smaller re-record: copy made, MP4 replaced, warnings given, original untouched', { skip: !have }, () => {
	const neu = path.join(clipDir, 'short.mp4');
	makeVideo(neu);
	const before = digest(bundle);
	const r = swap(bundle, neu);
	assert.equal(path.basename(r.copy), '02-text-gradients-studio (take 2).screenstudio');
	assert.equal(digest(bundle), before, 'the project it copied from is unchanged');
	const swapped = findMp4s(r.copy);
	assert.equal(swapped.length, 1);
	assert.equal(path.basename(swapped[0]), 'channel-1-display-0.mp4');
	assert.equal(probeVideo(swapped[0]).duration, probeVideo(neu).duration);
	assert.ok(r.warnings.some((w) => /after the new take ends/.test(w)));
	assert.ok(r.warnings.some((w) => /size changed/.test(w)));
	// Screen Studio's own files are left as they were.
	for (const f of ['recording/metadata.json', 'project.json', 'QuickLook/Preview.png']) {
		assert.deepEqual(fs.readFileSync(path.join(r.copy, f)), fs.readFileSync(path.join(bundle, f)), f);
	}
	assert.equal(nextCopyName(bundle).endsWith('(take 3).screenstudio'), true);
});

test('step shifts from the recorder metadata of both takes', { skip: !have }, () => {
	// The old take: its frame count matches the video inside the project.
	const oldFrames = probeVideo(findMp4s(bundle)[0]).frames;
	const v1 = path.join(work, 'out', '_work', '02-text-gradients', 'v1');
	fs.mkdirSync(v1, { recursive: true });
	fs.writeFileSync(path.join(v1, '02-text-gradients.take.json'), JSON.stringify({ output: { frames: oldFrames }, steps: [[2.4, 'click'], [5.0, 'drag'], [12.9, 'click'], [15.5, 'click']] }));
	const neu = path.join(clipDir, '02-text-gradients.mp4');
	makeVideo(neu, { size: '3456x1944', dur: 21.2 });
	fs.writeFileSync(path.join(clipDir, '02-text-gradients.take.json'), JSON.stringify({ output: { frames: 1272 }, steps: [[2.45, 'click'], [5.05, 'drag'], [13.4, 'click'], [16.0, 'click']] }));
	const r = swap(bundle, neu);
	assert.equal(r.warnings.length, 0, r.warnings.join(' '));
	assert.ok(r.shifts.matched);
	assert.deepEqual(r.shifts.pairs.map((p) => p.shift), [0.05, 0.05, 0.5, 0.5]);
	const zoom3 = r.shifts.zooms.find((z) => z.n === 3);
	assert.equal(zoom3.check, true, 'zoom 3 (12.2–18.9 s) covers steps that moved half a second');
	assert.equal(r.shifts.zooms.find((z) => z.n === 1).check, false);
});

test('no MP4, or two: it stops and changes nothing', { skip: !have }, () => {
	const two = path.join(work, 'two.screenstudio');
	execFileSync('cp', ['-c', '-R', bundle, two]);
	fs.copyFileSync(findMp4s(two)[0], path.join(two, 'recording', 'extra.mp4'));
	const neu = path.join(clipDir, 'short.mp4');
	assert.throws(() => swap(two, neu), /exactly one MP4/);
	assert.equal(fs.existsSync(path.join(work, 'two (take 2).screenstudio')), false);
});

test('pairs steps only while their labels match', () => {
	const r = stepShifts({ steps: [[1, 'click'], [2, 'type'], [3, 'click']] }, { steps: [[1.1, 'click'], [2.2, 'drag']] });
	assert.equal(r.pairs.length, 1);
	assert.equal(r.matched, false);
});

test('the original project is unchanged', { skip: !have }, () => {
	assert.equal(digest(FIXTURE), fixtureBefore);
	fs.rmSync(work, { recursive: true, force: true });
});
