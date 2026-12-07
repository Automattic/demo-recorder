// 60 fps capture with Apple's ScreenCaptureKit, through the Swift helper bin/sck-record (compiled
// by /demo-setup from tools/sck-record.swift).
//
// By default it records only our own window (Chromium or the WordPress Studio app), cropped to the
// page area, so a window on top can't spoil a take. Region capture records a rectangle of the
// screen instead: more robust, but nobody may use the Mac during the take.
//
// Needs Screen Recording permission for the app that runs Claude (System Settings → Privacy &
// Security → Screen & System Audio Recording). The system pointer is never captured; the cursor is
// drawn in post from the take's track.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCK_BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'sck-record');
export const SCK_SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'sck-record.swift');

const SCALE = 2; // the display's backing scale; /demo-setup checks for a 2x display

// Where the page's viewport is on screen, in device pixels.
export async function contentRect(page) {
	const r = await page.evaluate(() => ({
		x: window.screenX + (window.outerWidth - window.innerWidth),
		y: window.screenY + (window.outerHeight - window.innerHeight),
		w: window.innerWidth,
		h: window.innerHeight,
	}));
	return { x: r.x * SCALE, y: r.y * SCALE, w: r.w * SCALE, h: r.h * SCALE };
}

// ScreenCaptureKit delivers one frame per real screen update, stamped with when it was shown.
// (ffmpeg's AVFoundation input sampled on its own 60 Hz timer, which beat against the display's
// refresh: the cursor moved at ~30 Hz in a 60 fps file.)
export class ScreenCapture {
	// rect: the region to record, in device pixels. With window: { app, title, cropX, cropY } it
	// records only that window (covering windows aren't captured), cropped to the page area.
	constructor(rect, file, window = null) {
		this.rect = rect;
		this.file = file;
		this.window = window;
		this.frames = [];
		this.arrivals = [];
		this.stderr = '';
	}

	async start() {
		const { x, y, w, h } = this.rect; // device pixels; sck-record takes points
		const args = this.window
			? ['--app', this.window.app, '--title', this.window.title, '--x', this.window.cropX, '--y', this.window.cropY]
			: ['--x', x / SCALE, '--y', y / SCALE];
		this.proc = spawn(SCK_BIN, [...args, '--w', w / SCALE, '--h', h / SCALE, '--scale', SCALE, '--out', this.file].map(String), { stdio: ['pipe', 'pipe', 'pipe'] });
		let buf = '';
		this.proc.stdout.on('data', (d) => {
			buf += d.toString();
			let i;
			while ((i = buf.indexOf('\n')) >= 0) {
				const line = buf.slice(0, i);
				buf = buf.slice(i + 1);
				const m = line.match(/^frame ([\d.]+) ([\d.]+)/);
				if (m) {
					this.frames.push(+m[1]);
					this.arrivals.push(+m[2]);
				} else if (line === 'started') this.started = true;
			}
		});
		this.proc.stderr.on('data', (d) => (this.stderr += d));
		this.exited = new Promise((res) => this.proc.on('exit', res));
		const t0 = Date.now();
		while (!this.started || !this.frames.length) {
			if (this.proc.exitCode !== null) throw new Error(`Screen capture stopped at once: ${this.stderr.trim() || 'no message'}. ${permissionHint}`);
			if (Date.now() - t0 > 8000) {
				this.proc.kill('SIGKILL');
				throw new Error(`Screen capture produced no frames in 8 s. ${permissionHint} ${this.stderr.trim()}`);
			}
			await new Promise((r) => setTimeout(r, 30));
		}
	}

	// Frame times on the wall clock, and how many frames the writer had to drop.
	async stop() {
		this.proc.stdin.write('q\n');
		await this.exited;
		let offset = Infinity;
		for (let i = 0; i < this.frames.length; i++) offset = Math.min(offset, this.arrivals[i] - this.frames[i]);
		const dropped = +(this.stderr.match(/dropped (\d+)/)?.[1] || 0);
		return { frames: this.frames.map((t) => t + offset), dropped };
	}
}

export const permissionHint = 'Check that the app running Claude has Screen Recording permission (System Settings → Privacy & Security → Screen & System Audio Recording), then quit and reopen that app. macOS may also have shown a dialog asking for it, possibly behind other windows.';

// Chromium's window is found by a unique page title set for a moment while capture starts; the
// crop skips Chromium's tab strip and toolbar. Studio's window is frameless, so nothing to crop.
export async function windowSpec(page, { studio = false } = {}) {
	if (studio) return { app: 'WordPress Studio', title: 'WordPress Studio', cropX: 0, cropY: 0 };
	const m = await page.evaluate(() => ({ top: window.outerHeight - window.innerHeight, left: window.outerWidth - window.innerWidth }));
	const token = 'demo-capture-' + Math.random().toString(36).slice(2, 8);
	return { app: 'Chrom', title: token, cropX: m.left, cropY: m.top, token };
}

// The app macOS asks about: the one that runs Claude (and so this process). Screen Recording
// permission belongs to it, not to node or the capture helper.
export function hostApp() {
	const id = process.env.__CFBundleIdentifier || '';
	const known = {
		'com.anthropic.claudefordesktop': 'Claude',
		'com.apple.Terminal': 'Terminal',
		'com.googlecode.iterm2': 'iTerm',
		'com.mitchellh.ghostty': 'Ghostty',
		'dev.warp.Warp-Stable': 'Warp',
		'com.microsoft.VSCode': 'Visual Studio Code',
		'com.todesktop.230313mzl4w4u92': 'Cursor',
		'dev.zed.Zed': 'Zed',
	};
	if (known[id]) return known[id];
	if (/^jetbrains|^com\.jetbrains/i.test(id)) return 'your JetBrains IDE';
	return process.env.TERM_PROGRAM || id || 'the app running Claude';
}

// ---- can the screen be recorded? -----------------------------------------------------------
// Shared by /demo-setup (doctor.mjs) and record.mjs, which records headless when the answer is no.

export const helperBuilt = () => fs.existsSync(SCK_BIN) && fs.statSync(SCK_BIN).mtimeMs >= fs.statSync(SCK_SRC).mtimeMs;

// The main display (the one with the menu bar), in points, and its scale.
export function mainDisplay() {
	const m = spawnSync(SCK_BIN, ['--display'], { encoding: 'utf8', timeout: 10000 }).stdout?.match(/display (\d+) (\d+) ([\d.]+)/);
	return m ? { width: +m[1], height: +m[2], scale: +m[3] } : null;
}

// Room for the recording window: the page plus the browser's bars and the menu bar, at 2x.
export const displayFits = (d, viewport) => !!d && d.scale >= 2 && d.width >= viewport.width && d.height >= viewport.height + 125;

// A 1-second test capture of a corner of the screen: the only sure test of the permission.
export function testCapture() {
	const tmp = path.join(os.tmpdir(), `demo-recorder-test-${process.pid}-${Date.now()}.mov`);
	return new Promise((resolve) => {
		const p = spawn(SCK_BIN, ['--x', '0', '--y', '0', '--w', '64', '--h', '64', '--out', tmp], { stdio: ['pipe', 'pipe', 'pipe'] });
		let out = '';
		let err = '';
		let got = false;
		p.stdout.on('data', (b) => {
			out += b;
			if (!got && out.includes('frame ')) {
				got = true;
				setTimeout(() => p.stdin.write('q\n'), 1000);
			}
		});
		p.stderr.on('data', (b) => (err += b));
		p.on('error', () => {});
		const timer = setTimeout(() => p.kill('SIGKILL'), 6000);
		p.on('exit', () => {
			clearTimeout(timer);
			fs.rmSync(tmp, { force: true });
			resolve({ ok: got, err: err.trim() });
		});
	});
}

export const DISPLAY_FIX = 'The recording window needs a main display of at least 1728 x 1100 points for 16:9 (1296 x 1100 for 4:3), at Retina (2x). Either make the larger display the main one (System Settings → Displays → select it → Use as → Main display), or on a MacBook choose a larger size in System Settings → Displays (“More Space”). A 14-inch MacBook Pro needs “More Space” (1800 x 1169); a 16-inch one fits at its default size.';

export const permissionFix = (host) => `The first capture makes macOS ask whether ${host} may record the screen. If a dialog appeared, choose Open System Settings; otherwise open System Settings → Privacy & Security → Screen & System Audio Recording. Turn it on for ${host} (add it with + if it isn’t listed), then quit and reopen ${host}: macOS only applies the permission on restart. Quitting ends the conversation; afterwards, reopen it (or start a new one) and run /demo-setup again.`;

// What stands between this Mac and a screen recording at this size: [] when it's ready.
export async function screenProblems(viewport, host = hostApp()) {
	// For trying the fallback on a Mac where screen capture works (README, Development).
	if (process.env.DEMO_RECORDER_NO_SCREEN) return [{ id: 'permission', detail: `${host} has no Screen Recording permission (simulated by DEMO_RECORDER_NO_SCREEN)`, fix: permissionFix(host) }];
	if (process.platform !== 'darwin') return [{ id: 'macos', detail: 'screen capture needs a Mac', fix: null }];
	if (!helperBuilt()) return [{ id: 'helper', detail: 'the screen capture helper isn’t compiled', fix: 'Run /demo-setup: it compiles the helper (it needs the Xcode command line tools).' }];
	const problems = [];
	const d = mainDisplay();
	if (!displayFits(d, viewport)) problems.push({ id: 'display', detail: d ? `the main display is ${d.width} x ${d.height} points at ${d.scale}x, too small for a ${viewport.width} x ${viewport.height} recording window` : 'couldn’t read the main display', fix: DISPLAY_FIX });
	const cap = await testCapture();
	if (!cap.ok) problems.push({ id: 'permission', detail: `${host} has no Screen Recording permission${cap.err ? ` (${cap.err.split('\n')[0]})` : ''}`, fix: permissionFix(host) });
	return problems;
}
