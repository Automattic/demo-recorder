// The built-in checks after each encode (STANDARD, Review 3). Each returns
//   { id, rule, status: 'pass' | 'fail' | 'warn' | 'note', detail, retry }
// `retry: true` marks a failure another take might fix (dropped frames); the rest come from the
// script or the setup, and a retake would only repeat them.
import { spawnSync } from 'node:child_process';
import { ffmpegBin } from './ff.mjs';
import { outputTime, cursorAt } from './encode.mjs';

export const STILL_START = 1.8; // seconds of stillness the clip must open with
export const STILL_END = 2.3;

const r1 = (n) => Math.round(n * 10) / 10;

// Gaps in the capture while the page itself was moving (a drag, a scroll, a sketch). Outside those
// windows ScreenCaptureKit only sends a frame when something changes, so gaps mean nothing.
export function frameGaps(meta) {
	const ts = meta.frames.map((f) => f.ts);
	const gaps = [];
	for (const [a, b] of meta.pageMotion || []) {
		const inWin = ts.filter((t) => t >= a + 0.05 && t <= b);
		for (let i = 1; i < inWin.length; i++) {
			const gap = (inWin[i] - inWin[i - 1]) * 1000;
			if (gap > (1000 / 60) * 3) gaps.push([r1(outputTime(meta, inWin[i - 1])), Math.round(gap)]);
		}
	}
	return gaps;
}

// First and last moment anything happens: a cursor move, a press or a keycap.
export function activitySpan(meta) {
	const times = [];
	for (const e of meta.cursor.track) if ('t0' in e) times.push(e.t0, e.t0 + e.dur);
	for (const [t] of meta.cursor.presses) times.push(t);
	for (const [t] of meta.keys || []) times.push(t);
	for (const [t, l] of meta.markers) if (!['start', 'end', 'compressed'].includes(l)) times.push(t);
	if (!times.length) return null;
	return [Math.min(...times), Math.max(...times)];
}

// ffmpeg's freezedetect over a stretch of the encoded clip: how long the picture holds still from
// the start of the stretch. (Downscaled first: it's only looking for movement.)
export function stillFor(file, from, dur) {
	const { stderr } = spawnSync(ffmpegBin(), ['-hide_banner', '-ss', String(Math.max(0, from)), '-t', String(dur), '-i', file, '-vf', 'scale=864:-2,freezedetect=n=-55dB:d=0.3', '-an', '-f', 'null', '-'], { encoding: 'utf8' });
	const starts = [...stderr.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]);
	const ends = [...stderr.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => +m[1]);
	if (!starts.length || starts[0] > 0.1) return 0;
	return ends.length ? ends[0] - starts[0] : dur;
}

/**
 * @param {object} meta   the take's metadata (take.json)
 * @param {object} info   probe() of the encoded clip
 * @param {object} o
 * @param {number[]} o.length    [min, max] target seconds (soft)
 * @param {string}  [o.file]     the encoded clip, for the pixel checks
 */
export function runChecks(meta, info, { length, file = null } = {}) {
	const out = [];
	const add = (id, rule, status, detail, retry = false) => out.push({ id, rule, status, detail, retry });
	const W = meta.viewport.width * 2;
	const H = meta.viewport.height * 2;

	// Format (Capture 2 and 3).
	const fmtOk = info.size === `${W}x${H}` && info.codec === 'h264' && info.pixFmt === 'yuv420p' && info.fps === '60/1' && info.audioStreams === 0;
	add('format', 'Capture 2–3: 2x size, H.264 yuv420p, 60 fps, no audio', fmtOk ? 'pass' : 'fail', `${info.size} ${info.codec} ${info.pixFmt} ${info.fps} fps, ${info.audioStreams} audio`);

	// Frame rate (Capture 1).
	const expected = Math.round(info.duration * 60);
	const gaps = frameGaps(meta);
	const problems = [];
	if (meta.dropped) problems.push(`the capture dropped ${meta.dropped} frame(s)`);
	if (Math.abs(info.frames - expected) > 2) problems.push(`${info.frames} frames for ${info.duration} s (expected ${expected})`);
	if (gaps.length) problems.push(`${gaps.length} gap(s) over 50 ms while the page moved, at ${gaps.slice(0, 6).map(([t, g]) => `${t} s (${g} ms)`).join(', ')}`);
	add('framerate', 'Capture 1: a steady 60 fps', problems.length ? 'fail' : 'pass', problems.join('; ') || `${info.frames} frames, no drops, no gaps while the page moved`, true);

	// Still start and end (Start and end 1).
	const span = activitySpan(meta);
	const firstAct = span ? outputTime(meta, span[0]) : info.duration;
	const lastAct = span ? outputTime(meta, span[1]) : 0;
	const tail = info.duration - lastAct;
	let pixStart = null;
	let pixEnd = null;
	if (file) {
		pixStart = stillFor(file, 0, Math.min(STILL_START, info.duration));
		pixEnd = stillFor(file, info.duration - STILL_END, STILL_END);
	}
	const startOk = firstAct >= STILL_START - 0.05 && (pixStart === null || pixStart >= STILL_START - 0.15);
	const endOk = tail >= STILL_END - 0.05 && (pixEnd === null || pixEnd >= STILL_END - 0.15);
	add('still-start', 'Start and end 1: a still start (~2 s)', startOk ? 'pass' : 'fail', `first movement at ${r1(firstAct)} s` + (pixStart !== null ? `; picture still for ${r1(pixStart)} s` : ''));
	add('still-end', 'Start and end 1: a still end (~2.5 s)', endOk ? 'pass' : 'fail', `${r1(tail)} s after the last movement` + (pixEnd !== null ? `; picture still for the last ${r1(pixEnd)} s` : ''));

	// The cursor leaves the frame or rests cleanly (Start and end 3 and 4).
	const end = meta.endState || {};
	const endPos = cursorAt(meta.cursor.track, meta.end) || end.pos;
	const outOfFrame = endPos && (endPos[0] < 0 || endPos[1] < 0 || endPos[0] >= meta.viewport.width || endPos[1] >= meta.viewport.height);
	const restOk = outOfFrame || end.kind === 'quiet' || end.kind === 'out';
	add('clean-end', 'Start and end 3–4: the cursor leaves the frame or rests on nothing that reacts', restOk ? 'pass' : 'fail',
		outOfFrame ? 'the cursor ends out of frame' : `the cursor ends on ${end.kind || 'unknown'}${end.el ? ` (${end.el})` : ''}`);

	// No resting on links (Start and end 4): Chromium shows the URL in the corner.
	const clicks = meta.markers.filter(([, l]) => l === 'click').map(([t]) => t);
	const linkRests = (meta.rests || []).filter(([t, kind]) => kind === 'link' && !clicks.some((c) => c >= t && c - t < 0.8));
	add('link-rest', 'Start and end 4: never rest on a link', linkRests.length ? 'fail' : 'pass',
		linkRests.length ? `rests on a link at ${linkRests.map(([t, , el]) => `${r1(outputTime(meta, t))} s (${el})`).join(', ')}` : 'no rests on links');

	// Interaction rules the take's guard rails caught (Interaction 2 and 3).
	const w = meta.warnings || [];
	const byCode = (codes) => w.filter(([, c]) => codes.includes(c));
	const analog = byCode(['analog', 'tab-after-type', 'setValue']);
	add('analog', 'Interaction 3: use the analog control; no Tab after typing', analog.length ? 'fail' : 'pass', analog.map(([, , m]) => m).join(' ') || 'no typed values where a slider exists, no Tab after typing');
	// Interaction 7: controls that only appear on hover. Not a failure: a flag for the review to look
	// at the frames before each of these clicks, and to name in the notes if it looks wrong.
	const hover = (meta.hoverReveals || []).map((r) => `${r.el} at ${r1(outputTime(meta, r.at))} s`);
	add('hover', 'Interaction 7: check what appears on hover', hover.length ? 'warn' : 'pass', hover.length ? `moved to ${hover.length} control${hover.length > 1 ? 's' : ''} hidden until hover: ${hover.join('; ')}. Look at the frames just before: does the cursor seem to aim at something that isn't there yet?` : 'no controls hidden until hover');
	// Stand-ins (lib/standins.mjs): drawn in place of what the system shows outside the page. Never a
	// failure, but always listed, so the review names them and nobody takes them for the real UI.
	const drawn = (meta.standIns || []).map((d) => `${d.what} at ${r1(outputTime(meta, d.at))} s`);
	if (drawn.length) add('stand-ins', 'Stand-ins: drawn in place of system UI', 'note', `drawn, not recorded: ${drawn.join('; ')}. Say so when sharing the clip.`);
	const menus = byCode(['native-menu']);
	if (menus.length) add('native-menu', 'Stand-ins: system menus need take.pickOption()', 'fail', menus.map(([, , m]) => m).join(' '));
	const typing = byCode(['instant-type', 'paste']);
	add('typing', 'Interaction 2: human-paced typing', typing.length ? 'warn' : 'pass', typing.map(([, , m]) => m).join(' ') || 'all text typed with take.type()');

	// Length (Process 5): a target, never a limit.
	if (length) {
		const [lo, hi] = length;
		const inRange = info.duration >= lo && info.duration <= hi;
		add('length', `Process 5: about ${lo}–${hi} s (a target)`, inRange ? 'pass' : 'note', `${info.duration} s` + (inRange ? '' : `, outside the ${lo}–${hi} s target: say why in NOTES.md if the script needs it`));
	}
	return out;
}

export const failed = (checks) => checks.filter((c) => c.status === 'fail');
export const retryable = (checks) => failed(checks).some((c) => c.retry);

export function formatChecks(checks) {
	const icon = { pass: 'pass', fail: 'FAIL', warn: 'warn', note: 'note' };
	return checks.map((c) => `  ${icon[c.status].padEnd(4)}  ${c.rule}: ${c.detail}`).join('\n');
}

// Something on screen that isn't the page (a translate bar, a browser bubble, a notification):
// compare the first captured frame with a screenshot of the page taken at the same moment.
// Returns the regions that differ, as "top right" and so on; empty when they match.
export function foreignUi(captureFile, atSeconds, pageShot, viewport) {
	const w = 288;
	const h = Math.round((w * viewport.height) / viewport.width);
	const gray = (args) => spawnSync(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', ...args, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24 }).stdout;
	const a = gray(['-ss', String(Math.max(0, atSeconds)), '-i', captureFile]);
	const b = gray(['-i', pageShot]);
	if (!a?.length || a.length !== b?.length) return null;
	const B = 12;
	const where = new Set();
	for (let by = 0; by + B <= h; by += B) {
		for (let bx = 0; bx + B <= w; bx += B) {
			let sum = 0;
			for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) sum += Math.abs(a[y * w + x] - b[y * w + x]);
			if (sum / (B * B) > 24) {
				const v = by < h / 3 ? 'top' : by < (2 * h) / 3 ? 'middle' : 'bottom';
				const hz = bx < w / 3 ? 'left' : bx < (2 * w) / 3 ? 'centre' : 'right';
				where.add(`${v} ${hz}`);
			}
		}
	}
	return [...where];
}
