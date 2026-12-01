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
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCK_BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'sck-record');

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
