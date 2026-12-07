// Encoding, contact sheets and full-size frame grabs.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpegBin, ffprobeBin } from './ff.mjs';
import { renderStandIns, drawStandIns } from './standins.mjs';

const ff = (args) => execFileSync(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });

// One output per clip: H.264 High at CRF 2 (near-lossless; SSIM 0.9997 against a ProRes HQ
// master), about 12 MB for 22 s because still UI compresses extremely well. Import it straight
// into Screen Studio. (Tested 24 Nov: ProRes HQ was 3.1 GB and ProRes LT 1.2 GB for the same
// clip, and ProRes LT was less faithful than this.)
const MASTER = [
	'-c:v', 'libx264', '-preset', 'slow', '-crf', '2', '-tune', 'stillimage',
	'-profile:v', 'high', '-level', '5.2', '-pix_fmt', 'yuv420p',
	'-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
	'-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0',
	'-movflags', '+faststart', '-an',
];

// The rounded corner is about 20 px wide and 56 px tall at 2x. The patch comes from just beside
// it, which stays clear of the editor's breadcrumb text (it starts about 60 px in).
const CW = 20;
const CH = 56;
// The window's hairline border also shows in the bottom 2–3 rows; smear the row above over them.
export const CORNER_PATCH = `fillborders=bottom=3:mode=smear,split=3[base][l][r];` +
	`[l]crop=${CW}:${CH}:${CW}:ih-${CH}[lp];[r]crop=${CW}:${CH}:iw-${2 * CW}:ih-${CH}[rp];` +
	`[base][lp]overlay=0:H-${CH}[b1];[b1][rp]overlay=W-${CW}:H-${CH}`;

// ---- cursor drawn in post --------------------------------------------------------------
// The sprites are lib/cursor.js rendered at 2x (tools/render-cursor.mjs); the arrow tip is at
// HOTSPOT px. Positions come from the take's cursor track, so the cursor moves exactly along its
// planned path on every frame, whatever the page was doing.
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const HOTSPOT = 40;

export function cursorAt(track, T) {
	let pos = null;
	for (const e of track) {
		if ('t' in e) {
			if (e.t > T) break;
			pos = [e.x, e.y];
		} else {
			if (e.t0 > T) break;
			const k = e.dur > 0 ? Math.min(1, (T - e.t0) / e.dur) : 1;
			const f = k * (e.points.length - 1);
			const i = Math.min(e.points.length - 2, Math.floor(f));
			const [x0, y0] = e.points[i];
			const [x1, y1] = e.points[i + 1];
			pos = k >= 1 ? e.points.at(-1) : [x0 + (x1 - x0) * (f - i), y0 + (y1 - y0) * (f - i)];
		}
	}
	return pos;
}

function pressedAt(presses, T) {
	let down = false;
	for (const [t, d] of presses) {
		if (t > T) break;
		down = d;
	}
	return down;
}

// Compressed stretches (AI thinking time): inside [start, end] only every `step`-th frame is kept,
// so the stretch plays about `target` seconds long. The cursor stays put there, so nothing jumps.
function compressSteps(meta) {
	return (meta.compress || []).map(([s, e, target]) => ({ s, e, step: Math.max(1, Math.round((e - s) / target)) }));
}

function keepFrame(segs, T, fps) {
	for (const { s, e, step } of segs) if (T >= s && T < e) return Math.floor((T - s) * fps) % step === 0;
	return true;
}

// Where a moment of the take (wall-clock T) lands in the encoded clip, in seconds.
export function outputTime(meta, T) {
	let t = T - meta.start;
	for (const { s, e, step } of compressSteps(meta)) {
		if (T <= s) continue;
		const inside = Math.min(T, e) - s;
		t -= inside * (1 - 1 / step);
	}
	return t;
}

// Sprites as raw RGBA, decoded once.
function loadSprite(name) {
	const buf = execFileSync(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-i', path.join(ASSETS, name), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 24 });
	return { buf, w: 120, h: 120 };
}

// A keycap sprite (assets/keys/<name>.png), any size: its size comes from ffprobe.
const keySprites = new Map();
function keySprite(name) {
	if (!keySprites.has(name)) {
		const file = path.join(ASSETS, 'keys', `${name}.png`);
		const [w, h] = execFileSync(ffprobeBin(), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim().split(',').map(Number);
		const buf = execFileSync(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 26 });
		keySprites.set(name, { buf, w, h });
	}
	return keySprites.get(name);
}

// Which keycaps show at take time T, and how opaque: each fades in when shown, stays up until
// hidden, then lingers briefly and fades out. Returns [{ name, alpha, since }], oldest first.
const KEY_FADE_IN = 0.12;
const KEY_LINGER = 0.35;
const KEY_FADE_OUT = 0.22;
function keysAt(keys, T) {
	const spans = [];
	const open = new Map();
	for (const [t, name, shown] of keys || []) {
		if (shown) open.set(name, t);
		else if (open.has(name)) {
			spans.push([open.get(name), t, name]);
			open.delete(name);
		}
	}
	for (const [name, t] of open) spans.push([t, Infinity, name]);
	const out = [];
	for (const [t0, t1, name] of spans) {
		if (T < t0 || T > t1 + KEY_LINGER + KEY_FADE_OUT) continue;
		let a = Math.min(1, (T - t0) / KEY_FADE_IN);
		if (T > t1 + KEY_LINGER) a *= 1 - (T - t1 - KEY_LINGER) / KEY_FADE_OUT;
		out.push({ name, alpha: Math.max(0, a), since: t0 });
	}
	return out.sort((a, b) => a.since - b.since);
}

// Keycaps side by side, centred, near the bottom of the frame.
function drawKeys(frame, W, H, active) {
	if (!active.length) return;
	const gap = 20;
	const sprites = active.map((k) => keySprite(k.name));
	const total = sprites.reduce((n, sp) => n + sp.w, 0) + gap * (sprites.length - 1);
	let x = Math.round((W - total) / 2);
	for (let i = 0; i < sprites.length; i++) {
		blend(frame, W, H, sprites[i], x, H - sprites[i].h - 90, active[i].alpha);
		x += sprites[i].w + gap;
	}
}

function blend(frame, W, H, sprite, x0, y0, opacity = 1) {
	const { buf, w, h } = sprite;
	for (let y = 0; y < h; y++) {
		const fy = y0 + y;
		if (fy < 0 || fy >= H) continue;
		for (let x = 0; x < w; x++) {
			const fx = x0 + x;
			if (fx < 0 || fx >= W) continue;
			const s = (y * w + x) * 4;
			const a = buf[s + 3];
			if (a === 0) continue;
			const d = (fy * W + fx) * 3;
			const k = (a / 255) * opacity;
			frame[d] = buf[s] * k + frame[d] * (1 - k);
			frame[d + 1] = buf[s + 1] * k + frame[d + 1] * (1 - k);
			frame[d + 2] = buf[s + 2] * k + frame[d + 2] * (1 - k);
		}
	}
}

// A take is a sparse capture (ScreenCaptureKit's capture.mov, or headless frames listed in
// frames.ffconcat) plus the cursor track and any stand-ins.
// ffmpeg makes a constant 60 fps timeline and trims it; Node draws the cursor onto each frame at
// its exact position; a second ffmpeg encodes. (ffmpeg's own sendcmd + overlay applied positions
// in uneven batches: a cursor moving 10 px per frame came out as 0 20 10 0 30 0 0 ...)
export async function encodeTake(meta, dir, out) {
	fs.mkdirSync(path.dirname(out), { recursive: true });
	const W = meta.viewport.width * 2;
	const H = meta.viewport.height * 2;
	const fps = 60;
	const first = meta.frames[0].ts;
	const ss = Math.max(0, meta.start - first);
	const dur = meta.end - meta.start;
	// ScreenCaptureKit only sends a frame when something changes, so first make a constant 60 fps
	// timeline (fps repeats frames across still stretches; tpad extends the still ending), then
	// trim it. Seeking into the sparse capture instead lost part of the opening still.
	// macOS rounds the window's bottom corners; CORNER_PATCH covers them (see above). Headless
	// frames are the page alone: nothing to cover.
	const headless = meta.file.endsWith('.ffconcat');
	const graph = `[0:v]fps=${fps}:round=near,tpad=stop_mode=clone:stop_duration=6,` +
		`trim=start=${ss.toFixed(4)}:duration=${dur.toFixed(4)},setpts=PTS-STARTPTS,${headless ? '' : CORNER_PATCH + ','}` +
		`scale=in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int,format=rgb24[v]`;
	const input = headless ? ['-f', 'concat', '-safe', '0', '-i', path.join(dir, meta.file)] : ['-i', path.join(dir, meta.file)];
	const standIns = await renderStandIns(meta.overlays);
	const dec = spawn(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', ...input, '-filter_complex', graph, '-map', '[v]', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
	const enc = spawn(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-',
		'-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int', ...MASTER, out], { stdio: ['pipe', 'inherit', 'inherit'] });
	const encDone = new Promise((res, rej) => enc.on('exit', (c) => (c === 0 ? res() : rej(new Error('encode failed: ' + c)))));
	const sprites = { up: loadSprite('cursor.png'), down: loadSprite('cursor-pressed.png') };
	const segs = compressSteps(meta);
	const frameSize = W * H * 3;
	let frame = Buffer.allocUnsafe(frameSize);
	let filled = 0;
	let i = 0;
	for await (const chunk of dec.stdout) {
		let off = 0;
		while (off < chunk.length) {
			const n = Math.min(frameSize - filled, chunk.length - off);
			chunk.copy(frame, filled, off, off + n);
			filled += n;
			off += n;
			if (filled < frameSize) break;
			const T = meta.start + i / fps;
			if (!keepFrame(segs, T, fps)) {
				i++;
				filled = 0;
				continue;
			}
			const pos = cursorAt(meta.cursor.track, T);
			// Stand-ins sit under the cursor; keycaps stay on top of everything.
			drawStandIns(frame, W, H, meta.overlays, standIns, T, pos, blend);
			if (pos) {
				const sprite = pressedAt(meta.cursor.presses, T) ? sprites.down : sprites.up;
				blend(frame, W, H, sprite, Math.round(pos[0] * 2 - HOTSPOT), Math.round(pos[1] * 2 - HOTSPOT));
			}
			drawKeys(frame, W, H, keysAt(meta.keys, T));
			i++;
			const ok = enc.stdin.write(frame);
			frame = Buffer.allocUnsafe(frameSize); // the written one belongs to the stream now
			filled = 0;
			if (!ok) await new Promise((r) => enc.stdin.once('drain', r));
		}
	}
	enc.stdin.end();
	await encDone;
	return i;
}

export function probe(file) {
	const j = JSON.parse(execFileSync(ffprobeBin(), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }));
	const v = j.streams.find((s) => s.codec_type === 'video');
	return {
		size: `${v.width}x${v.height}`,
		codec: v.codec_name,
		pixFmt: v.pix_fmt,
		fps: v.r_frame_rate,
		duration: +(+j.format.duration).toFixed(2),
		bitrateMbps: +(j.format.bit_rate / 1e6).toFixed(1),
		audioStreams: j.streams.filter((s) => s.codec_type === 'audio').length,
		frames: +v.nb_frames,
	};
}

export function contactSheet(file, out, { cols = 4, rows = 6 } = {}) {
	const { duration } = probe(file);
	const n = cols * rows;
	const step = duration / n;
	ff(['-i', file, '-vf', `fps=1/${step.toFixed(4)},scale=-2:486,pad=iw+8:ih+8:4:4:black,tile=${cols}x${rows}`, '-frames:v', '1', '-q:v', '3', out]);
}

export function grab(file, t, out) {
	ff(['-ss', String(Math.max(0, t)), '-i', file, '-frames:v', '1', out]);
}
