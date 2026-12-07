// Headless capture: Chromium streams its own rendered frames (DevTools Page.startScreencast), so no
// screen, no Screen Recording permission and no particular display are needed, and the Mac stays
// free to use during a take. Only the page is in the picture: nothing the system draws outside it
// (a <select>'s menu, a file picker, a drag from the desktop) can appear, so clips use stand-ins
// for those (lib/standins.mjs).
//
// Like ScreenCaptureKit, Chromium sends a frame only when the page repaints, stamped with when it
// was drawn (wall-clock seconds, the same clock as the take's). The encode turns the sparse frames
// into a steady 60 fps.
import fs from 'node:fs';
import path from 'node:path';

const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

export class Screencast {
	constructor(context, page, dir, { width, height }) {
		this.context = context;
		this.page = page;
		this.dir = dir;
		this.W = width * 2;
		this.H = height * 2;
		this.frames = []; // { ts, file }
		this.writes = [];
	}

	async start() {
		fs.mkdirSync(this.dir, { recursive: true });
		this.cdp = await this.context.newCDPSession(this.page);
		this.cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
			// Ack first: Chromium holds the next frame until this one is acknowledged.
			this.cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
			const buf = Buffer.from(data, 'base64');
			// Now and then the first frame is a stale one from before the page took its size (87 px
			// short, the height of a browser window's toolbar): skip any frame that isn't the full page.
			const [w, h] = pngSize(buf);
			if (w !== this.W || h !== this.H) {
				this.wrongSize = [w, h];
				return;
			}
			const file = `f${String(this.frames.length).padStart(6, '0')}.png`;
			this.frames.push({ ts: metadata.timestamp ?? Date.now() / 1000, file });
			this.writes.push(fs.promises.writeFile(path.join(this.dir, file), buf));
		});
		await this.cdp.send('Page.startScreencast', { format: 'png', maxWidth: this.W, maxHeight: this.H, everyNthFrame: 1 });
		// A still page sends nothing: ask for a repaint now and then until a full-size frame lands.
		const t0 = Date.now();
		let nudged = 0;
		while (!this.frames.length) {
			if (Date.now() - t0 > 300 * (nudged + 1)) {
				nudged++;
				await this.page.evaluate(() => new Promise((r) => {
					const d = document.createElement('div');
					d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none';
					document.documentElement.appendChild(d);
					requestAnimationFrame(() => requestAnimationFrame(() => (d.remove(), r())));
				})).catch(() => {});
			}
			if (Date.now() - t0 > 8000) {
				throw new Error(this.wrongSize ? `Headless capture sends ${this.wrongSize[0]} x ${this.wrongSize[1]} frames, not ${this.W} x ${this.H} (2x).` : 'Headless capture produced no frames in 8 s.');
			}
			await new Promise((r) => setTimeout(r, 20));
		}
	}

	// Stops, waits for every frame to be on disk, and writes frames.ffconcat: each frame shown
	// until the next one arrived. Returns the frame times.
	async stop(until) {
		await this.cdp.send('Page.stopScreencast').catch(() => {});
		await Promise.all(this.writes);
		await this.cdp.detach().catch(() => {});
		const lines = ['ffconcat version 1.0'];
		this.frames.forEach((f, i) => {
			const next = this.frames[i + 1]?.ts ?? Math.max(f.ts + 1 / 60, until + 1);
			lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.ts).toFixed(6)}`);
		});
		// The concat demuxer ignores the last entry's duration unless the file is listed once more.
		lines.push(`file '${this.frames.at(-1).file}'`);
		fs.writeFileSync(path.join(this.dir, 'frames.ffconcat'), lines.join('\n') + '\n');
		return { frames: this.frames.map((f) => f.ts), dropped: 0 };
	}
}
