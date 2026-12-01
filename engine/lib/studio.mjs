// Drives the WordPress Studio desktop app (Electron) for AI demos.
//
// Studio must be running with remote debugging (the port is studioApp.debugPort in
// demo.config.json): quit it, then
//   open -a Studio --args --remote-debugging-port=9333
// Quitting Studio stops its sites; start them again with `studio start --skip-browser`.
//
// The app UI is a normal page, so Playwright drives it. The site preview is an Electron <webview>,
// which Playwright doesn't attach to; we talk to it over its own DevTools socket to read element
// positions, and click through the UI page at the matching coordinates (as a real click would).
import { chromium } from 'playwright';

let STUDIO_DEBUG = 'http://localhost:9333';

export const studioHint = (port) => `Start WordPress Studio with remote debugging: quit Studio (this stops its sites), then run\n  open -a Studio --args --remote-debugging-port=${port}\nand start the site again with \`studio site start --skip-browser\` in its folder.`;

export async function studioReachable(port = 9333) {
	try {
		const r = await fetch(`http://localhost:${port}/json/version`, { signal: AbortSignal.timeout(1500) });
		return r.ok;
	} catch {
		return false;
	}
}

export async function connectStudio(port = 9333) {
	STUDIO_DEBUG = `http://localhost:${port}`;
	if (!(await studioReachable(port))) throw new Error(studioHint(port));
	const browser = await chromium.connectOverCDP(STUDIO_DEBUG);
	const context = browser.contexts()[0];
	const ui = context.pages().find((p) => p.url().startsWith('file:'));
	if (!ui) throw new Error('Studio UI page not found. Is Studio running with --remote-debugging-port?');
	return { browser, context, ui };
}

// Frame the frameless Studio window at our standard size, top-left of the main display.
// (Electron has no Browser.setWindowBounds over CDP; the renderer can resize its own window.)
export async function frameWindow(ui, width = 1728, height = 972) {
	await ui.evaluate(([w, h]) => {
		window.moveTo(0, 0);
		window.resizeTo(w, h);
	}, [width, height]);
	await ui.waitForTimeout(500);
	return ui.evaluate(() => [innerWidth, innerHeight, screenX, screenY]);
}

// A tiny DevTools client for the preview <webview>.
export class Preview {
	// `match`: part of the preview's URL (say 'localhost:8884'), for when several sites have previews.
	static async open(match) {
		const list = await (await fetch(`${STUDIO_DEBUG}/json/list`)).json();
		const views = list.filter((t) => t.type === 'webview');
		const target = (match && views.find((t) => t.url.includes(match))) || views[0];
		if (!target) throw new Error('No Studio preview (webview) found');
		const p = new Preview();
		p.ws = new WebSocket(target.webSocketDebuggerUrl);
		p.id = 0;
		p.pending = new Map();
		p.ws.onmessage = (e) => {
			const m = JSON.parse(e.data);
			if (m.id && p.pending.has(m.id)) {
				p.pending.get(m.id)(m);
				p.pending.delete(m.id);
			}
		};
		await new Promise((r, j) => {
			p.ws.onopen = r;
			p.ws.onerror = j;
		});
		return p;
	}

	send(method, params = {}) {
		const id = ++this.id;
		this.ws.send(JSON.stringify({ id, method, params }));
		return new Promise((r) => this.pending.set(id, r));
	}

	async eval(expression) {
		const m = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
		if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.text + ' ' + (m.result.exceptionDetails.exception?.description || ''));
		return m.result?.result?.value;
	}

	async goto(url) {
		await this.eval(`location.href = ${JSON.stringify(url)}`);
		await new Promise((r) => setTimeout(r, 300));
		for (let i = 0; i < 100; i++) {
			if ((await this.eval('document.readyState').catch(() => null)) === 'complete') return;
			await new Promise((r) => setTimeout(r, 100));
		}
	}

	// Bounding box of the first element matching `selector`, in preview CSS pixels.
	async box(selector) {
		return this.eval(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
	}

	close() {
		this.ws.close();
	}
}

// Where the preview sits inside the UI page, so preview coordinates can be clicked through the UI.
// With several previews open, the visible one is the one with a size.
export async function previewOffset(ui) {
	for (const w of await ui.locator('webview').all()) {
		const box = await w.boundingBox();
		if (box && box.width > 100 && box.height > 100) return box;
	}
	throw new Error('No visible webview in the Studio UI');
}
