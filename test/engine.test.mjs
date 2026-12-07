// Engine tests that need no screen and no network: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { humanPath, rng } from '../engine/lib/motion.mjs';
import { normalise, viewportFor, lengthRange, seedFor } from '../engine/lib/config.mjs';
import { outputTime, cursorAt } from '../engine/lib/encode.mjs';
import { runChecks, foreignUi, activitySpan } from '../engine/lib/checks.mjs';
import { parseStandard } from '../engine/lib/notes.mjs';
import { lastJson, identityIssues } from '../engine/lib/wordpress.mjs';
import { ffmpegBin } from '../engine/lib/ff.mjs';
import { menuLayout, rowAt, alphaAt, litRow, FADE_IN, FADE_OUT, ROW_H } from '../engine/lib/standins.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'demo-recorder-test-'));

test('the same seed gives the same cursor path', () => {
	const a = humanPath([100, 100], [900, 500], rng(42));
	const b = humanPath([100, 100], [900, 500], rng(42));
	const c = humanPath([100, 100], [900, 500], rng(43));
	assert.deepEqual(a, b);
	assert.notDeepEqual(a.points, c.points);
	assert.deepEqual(a.points.at(-1), [900, 500]);
});

test('each clip gets its own stable seed', () => {
	assert.equal(seedFor('03-notes'), seedFor('03-notes'));
	assert.notEqual(seedFor('03-notes'), seedFor('04-icons'));
});

test('config: viewports, defaults and errors', () => {
	assert.deepEqual(viewportFor('16:9'), { width: 1728, height: 972 });
	assert.deepEqual(viewportFor('4:3'), { width: 1296, height: 972 });
	const c = normalise({ kind: 'web', url: 'http://localhost:3000/' });
	assert.equal(c.url, 'http://localhost:3000');
	assert.equal(c.capture, 'region'); // STANDARD, Capture 6: hands off during takes
	assert.deepEqual(lengthRange(c, {}), [15, 30]);
	assert.deepEqual(lengthRange(c, { type: 'ai' }), [30, 45]);
	assert.deepEqual(lengthRange(c, { length: [20, 50] }), [20, 50]);
	assert.throws(() => normalise({ aspect: '1:1' }), /aspect/);
	assert.equal(normalise({ capture: 'headless' }).capture, 'headless');
	assert.throws(() => normalise({ capture: 'screen' }), /capture/);
	assert.throws(() => normalise({ kind: 'wordpress' }), /site.path/);
	const wp = normalise({ kind: 'wordpress', site: { path: '~/Studio/x' } });
	assert.equal(wp.site.path, path.join(os.homedir(), 'Studio/x'));
	assert.deepEqual(wp.site.cli, ['studio', 'wp']);
});

test('compressed waiting maps to output time', () => {
	const meta = { start: 100, compress: [[110, 130, 4]] }; // 20 s shown as 4 s
	assert.equal(outputTime(meta, 105), 5);
	assert.equal(outputTime(meta, 110), 10);
	assert.ok(Math.abs(outputTime(meta, 130) - 14) < 0.01);
	assert.ok(Math.abs(outputTime(meta, 140) - 24) < 0.01);
});

test('cursor position follows rests and moves', () => {
	const track = [{ t: 0, x: 10, y: 10 }, { t0: 1, dur: 1, points: [[10, 10], [20, 10], [30, 10]] }];
	assert.deepEqual(cursorAt(track, 0.5), [10, 10]);
	assert.deepEqual(cursorAt(track, 1.5), [20, 10]);
	assert.deepEqual(cursorAt(track, 3), [30, 10]);
});

// A synthetic take: still for 2 s, one move and click, still for 2.6 s.
function fakeTake(over = {}) {
	const start = 1000;
	return {
		viewport: { width: 1728, height: 972 },
		start,
		end: start + 8,
		frames: Array.from({ length: 100 }, (_, i) => ({ ts: start + i * 0.08 })),
		dropped: 0,
		pageMotion: [],
		markers: [[start, 'start'], [start + 3.2, 'click'], [start + 8, 'end']],
		rests: [[start + 3, 'interactive', 'button']],
		warnings: [],
		cursor: { track: [{ t: start - 1, x: 1500, y: 800 }, { t0: start + 2.1, dur: 0.9, points: [[1500, 800], [400, 300]] }, { t0: start + 4.6, dur: 0.8, points: [[400, 300], [1800, 400]] }], presses: [[start + 3.2, true], [start + 3.3, false]] },
		keys: [],
		compress: [],
		endState: { pos: [1800, 400], kind: 'out' },
		...over,
	};
}
const info = { size: '3456x1944', codec: 'h264', pixFmt: 'yuv420p', fps: '60/1', audioStreams: 0, duration: 8, frames: 480 };
const byId = (checks) => Object.fromEntries(checks.map((c) => [c.id, c]));

test('checks pass on a clean take', () => {
	const c = byId(runChecks(fakeTake(), info, { length: [5, 30] }));
	for (const id of ['format', 'framerate', 'still-start', 'still-end', 'clean-end', 'link-rest', 'analog', 'hover', 'length']) assert.equal(c[id].status, 'pass', `${id}: ${c[id].detail}`);
});

test('checks catch a busy start, a rest on a link, a typed slider value and a dropped frame', () => {
	const m = fakeTake({
		dropped: 2,
		rests: [[1003, 'link', 'a.more']],
		warnings: [[1004, 'analog', 'Typed into "Radius", which has a slider.']],
	});
	m.cursor.track[1].t0 = 1000.8;
	m.markers = [[1000, 'start'], [1006, 'click'], [1008, 'end']];
	const c = byId(runChecks(m, info, { length: [15, 30] }));
	assert.equal(c['still-start'].status, 'fail');
	assert.equal(c['link-rest'].status, 'fail');
	assert.equal(c.analog.status, 'fail');
	assert.equal(c.framerate.status, 'fail');
	assert.equal(c.framerate.retry, true);
	// Length is a target, never a failure.
	assert.equal(c.length.status, 'note');
});

test('moves to controls hidden until hover are flagged for review, never failed', () => {
	const flagged = byId(runChecks(fakeTake({ hoverReveals: [{ at: 1003, el: 'add reaction' }] }), info, {}));
	assert.equal(flagged.hover.status, 'warn');
	assert.match(flagged.hover.detail, /add reaction at 3 s/);
});

test('a cursor resting on something that reacts fails the clean end', () => {
	const m = fakeTake({ endState: { pos: [400, 300], kind: 'interactive', el: 'button' } });
	m.cursor.track = m.cursor.track.slice(0, 2);
	assert.equal(byId(runChecks(m, info, {}))['clean-end'].status, 'fail');
});

test('activity span covers moves, presses and keys', () => {
	const [a, b] = activitySpan(fakeTake());
	assert.equal(a, 1002.1);
	assert.ok(Math.abs(b - 1005.4) < 1e-9);
});

test('foreign UI: a bar over the page is found, a clean frame passes', () => {
	const dir = tmp();
	const page = path.join(dir, 'page.png');
	const clean = path.join(dir, 'clean.png');
	const barred = path.join(dir, 'barred.png');
	const ff = (args) => assert.equal(spawnSync(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-y', ...args]).status, 0);
	ff(['-f', 'lavfi', '-i', 'color=c=0xf6f1ea:s=3456x1944', '-vf', 'drawbox=x=200:y=400:w=1200:h=800:color=white:t=fill', '-frames:v', '1', page]);
	ff(['-i', page, '-frames:v', '1', clean]);
	ff(['-i', page, '-vf', 'drawbox=x=2600:y=10:w=800:h=90:color=0x222222:t=fill', '-frames:v', '1', barred]);
	const vp = { width: 1728, height: 972 };
	assert.deepEqual(foreignUi(clean, 0, page, vp), []);
	assert.deepEqual(foreignUi(barred, 0, page, vp), ['top right']);
});

test('the standard parses into rules, with built-in ones marked', () => {
	const rules = parseStandard(fs.readFileSync(path.join(ROOT, 'skills/record-demo/STANDARD.md'), 'utf8'));
	assert.ok(rules.length > 40);
	const capture1 = rules.find((r) => r.part === 'Part 1' && r.section === 'Capture' && r.n === 1);
	assert.equal(capture1.builtIn, true);
	assert.ok(rules.some((r) => r.part === 'Part 2'));
});

test('WP-CLI output: the last JSON line wins', () => {
	assert.deepEqual(lastJson('Warning: x\n{"post": 12}\n'), { post: 12 });
	assert.deepEqual(lastJson('Success\nnoise {"a":1}'), { a: 1 });
	assert.equal(lastJson('just text'), 'just text');
});

test('site identity: its own name, a logo and the persona\'s avatar', () => {
	const people = [
		{ login: 'admin', name: 'Mara', first: 'Mara', last: 'Lind', persona: true, avatar: 'image' },
		{ login: 'ruth', name: 'Ruth', first: 'Ruth', last: 'Okafor', persona: false, avatar: 'initials' },
	];
	const good = { name: 'Second Pass', tagline: 'Notes on drafts', logo: 12, avatarPlugin: true, people };
	assert.deepEqual(identityIssues(good), []);
	const bad = identityIssues({ ...good, name: 'Mara Lind', logo: 0, avatarPlugin: false, people: [{ ...people[0], avatar: 'initials' }, people[1]] });
	assert.equal(bad.length, 4);
	assert.match(bad[0], /persona's own name/);
	assert.match(identityIssues({ ...good, name: 'My WordPress Website' })[0], /no name of its own/);
	assert.match(identityIssues({ ...good, name: 'admin' })[0], /persona's own name/);
});

// docs/GUIDE.md is written from the standard: every section and every rule's headline appears in it.
test('the guide covers every section and rule headline of the standard', () => {
	const std = fs.readFileSync(path.join(ROOT, 'skills/record-demo/STANDARD.md'), 'utf8');
	const guide = fs.readFileSync(path.join(ROOT, 'docs/GUIDE.md'), 'utf8');
	const missing = [];
	let part = '';
	for (const line of std.split('\n')) {
		const p = line.match(/^## (Part \d+)/);
		if (p) part = p[1];
		const s = line.match(/^### (.+)/);
		if (s && !/Feature notes/.test(s[1]) && !guide.includes(`### ${s[1].trim()}`)) missing.push(`section: ${s[1]}`);
		const b = line.match(/^\d+\. \*\*(.+?)\*\*/);
		if (b && !guide.includes(`**${b[1]}**`)) missing.push(`${part} rule: ${b[1]}`);
	}
	const p3 = std.match(/^## Part 3: (.+)$/m);
	if (p3 && !guide.includes(p3[1].replace(/^the /, 'The '))) missing.push(`part 3: ${p3[1]}`);
	assert.deepEqual(missing, []);
});

test('stand-in menus open below their control, flip above near the bottom, and stay in frame', () => {
	const viewport = { width: 1728, height: 972 };
	const widths = [60, 120, 90];
	const below = menuLayout({ anchor: { x: 100, y: 200, width: 300, height: 40 }, widths, viewport });
	assert.equal(below.box.y, 248);
	assert.equal(below.box.w, 300, 'as wide as the control');
	assert.equal(below.rows.length, 3);
	assert.equal(below.rows[1].y - below.rows[0].y, ROW_H);
	const above = menuLayout({ anchor: { x: 100, y: 880, width: 300, height: 40 }, widths, viewport });
	assert.ok(above.box.y + above.box.h <= 880, 'opens above when there is no room below');
	const edge = menuLayout({ anchor: { x: 1650, y: 200, width: 200, height: 40 }, widths, viewport });
	assert.ok(edge.box.x + edge.box.w <= viewport.width - 16, 'pulled back inside the frame');
	const centred = menuLayout({ anchor: null, widths, viewport, icon: true, minWidth: 360 });
	assert.equal(centred.box.x, (viewport.width - centred.box.w) / 2);
	assert.equal(centred.box.w, 360);
});

test('stand-ins fade in and out, and light the row under the cursor until the click', () => {
	const { rows } = menuLayout({ anchor: { x: 100, y: 200, width: 300, height: 40 }, widths: [60, 60, 60], viewport: { width: 1728, height: 972 } });
	const ov = { t0: 10, t1: 12, rows, chosen: 2, clickAt: 11.5 };
	assert.equal(alphaAt(ov, 9.9), 0);
	assert.ok(Math.abs(alphaAt(ov, 10 + FADE_IN / 2) - 0.5) < 1e-9);
	assert.equal(alphaAt(ov, 11), 1);
	assert.ok(alphaAt(ov, 12 + FADE_OUT + 0.01) === 0);
	const mid = (r) => [r.x + 20, r.y + r.h / 2];
	assert.equal(rowAt(rows, [5, 5]), -1);
	assert.equal(litRow(ov, 11, mid(rows[0])), 0, 'the row under the cursor');
	assert.equal(litRow(ov, 11.6, mid(rows[0])), 2, 'the chosen row stays lit after the click');
});

test('stand-ins are always listed for the review; a clicked <select> in a headless take fails', () => {
	const listed = byId(runChecks(fakeTake({ standIns: [{ at: 1004, what: 'the menu of the "Category" dropdown' }] }), info, {}));
	assert.equal(listed['stand-ins'].status, 'note');
	assert.match(listed['stand-ins'].detail, /Category.*at 4 s/);
	assert.equal(byId(runChecks(fakeTake(), info, {}))['stand-ins'], undefined, 'no stand-ins, no line');
	const menu = byId(runChecks(fakeTake({ warnings: [[1003, 'native-menu', 'Clicked a dropdown']] }), info, {}));
	assert.equal(menu['native-menu'].status, 'fail');
});
