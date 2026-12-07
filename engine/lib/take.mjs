// One recording take: Chromium (or the WordPress Studio app) at a real 2x scale factor, a cursor
// that moves like a hand and is drawn onto the frames afterwards, and 60 fps capture: of the
// screen (ScreenCaptureKit), or headless, from Chromium's own frames (no screen needed).
//
// Clips get a Take and call its methods: click, type, setValue, drag, tapKey, wheel, pause...
// The rules of the standard that can be code are code here: rhythm typing, the analog-control
// guard, keycaps, a quiet random cursor start, a clean end.
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { humanPath, rng } from './motion.mjs';
import { ScreenCapture, contentRect, windowSpec } from './screencap.mjs';
import { connectStudio, frameWindow } from './studio.mjs';
import { Screencast } from './screencast.mjs';
import { FONT, menuLayout, cardLayout, describeStandIns } from './standins.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;

// How far the cursor's random start keeps from the first thing it touches, in CSS px.
export const START_CLEARANCE = 250;
const START_MARGIN = 60;

// Runs in the page: what's under a point, looking through same-origin iframes (the block editor's
// canvas is one). 'quiet' means nothing there reacts to the pointer; 'link' gets its own kind
// because Chromium shows a link's URL in the corner while the pointer rests on it.
export function probePoints(points) {
	const REACTIVE = 'button,input,select,textarea,summary,label,[role=button],[role=link],[role=menuitem],[role=menuitemradio],[role=option],[role=tab],[role=slider],[role=checkbox],[role=radio],[role=switch],[role=textbox],[role=combobox],[role=spinbutton],[role=treeitem],[role=gridcell],[contenteditable=""],[contenteditable=true],[tabindex]:not([tabindex="-1"]),[title],[data-block],[draggable=true],webview,iframe,video,audio';
	const one = ([x0, y0]) => {
		let x = x0;
		let y = y0;
		let doc = document;
		let el = doc.elementFromPoint(x, y);
		for (let depth = 0; el && /^(IFRAME|FRAME)$/.test(el.tagName) && depth < 4; depth++) {
			let inner = null;
			try {
				inner = el.contentDocument;
			} catch {}
			if (!inner) break;
			const r = el.getBoundingClientRect();
			x -= r.left;
			y -= r.top;
			doc = inner;
			el = doc.elementFromPoint(x, y);
		}
		if (!el) return { kind: 'none' };
		const desc = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
		if (el.closest('a[href]')) return { kind: 'link', el: desc };
		const pointer = doc.defaultView.getComputedStyle(el).cursor === 'pointer';
		if (pointer || el.closest(REACTIVE)) return { kind: 'interactive', el: desc };
		return { kind: 'quiet', el: desc };
	};
	return points.map(one);
}

// Runs in the page: the slider that belongs to a field. A field and its slider share a small
// wrapper (WordPress's RangeControl puts a number box beside the slider); a wrapper holding
// other fields is a form, not a control, so the search stops there.
export function findSlider(el) {
	const SLIDER = 'input[type=range],[role=slider]';
	if (el.matches(SLIDER)) return el;
	const FIELDS = 'input:not([type=hidden]),select,textarea,[role=slider],[role=spinbutton],[role=textbox],[contenteditable=true]';
	for (let a = el.parentElement, i = 0; a && i < 5; a = a.parentElement, i++) {
		const fields = [...a.querySelectorAll(FIELDS)];
		const sliders = fields.filter((f) => f.matches(SLIDER));
		if (sliders.length === 1 && fields.length <= 3) return sliders[0];
		if (fields.length > 3 || sliders.length > 1) return null;
	}
	return null;
}

// Runs in the page: a drag event at a point, on whatever is there (looking into same-origin
// iframes), with the file prepared in window.__demoDrag. Sends dragenter and dragleave as the
// element under the point changes, the way a real drag does.
export function dragEvent([[x0, y0], type]) {
	const st = window.__demoDrag;
	if (!st) return null;
	let x = x0;
	let y = y0;
	let doc = document;
	let el = doc.elementFromPoint(x, y);
	for (let depth = 0; el && /^(IFRAME|FRAME)$/.test(el.tagName) && depth < 4; depth++) {
		let inner = null;
		try {
			inner = el.contentDocument;
		} catch {}
		if (!inner) break;
		const r = el.getBoundingClientRect();
		x -= r.left;
		y -= r.top;
		doc = inner;
		el = doc.elementFromPoint(x, y);
	}
	if (!el) return null;
	const make = (t) => new doc.defaultView.DragEvent(t, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: st.dt });
	if (st.el !== el) {
		if (st.el) st.el.dispatchEvent(make('dragleave'));
		el.dispatchEvent(make('dragenter'));
		st.el = el;
	}
	el.dispatchEvent(make(type));
	if (type === 'drop') window.__demoDrag = null;
	return el.tagName;
}

export class Take {
	/**
	 * @param {object} o
	 * @param {number} o.seed        drives every random choice, so a take can be repeated
	 * @param {{width:number,height:number}} o.viewport  CSS px; always rendered at 2x
	 * @param {'window'|'region'|'headless'} o.capture
	 * @param {object} [o.site]      a WordPressSite, for logged-in cookies
	 * @param {number[]} [o.start]   a cursor start to reuse from an earlier take
	 * @param {number} [o.studioPort]
	 */
	constructor({ seed = 1, viewport, capture = 'window', site = null, start = null, studioPort = 9333, rehearse = null } = {}) {
		this.seed = seed;
		this.viewport = viewport;
		this.captureMode = capture;
		this.site = site;
		this.studioPort = studioPort;
		this.rehearse = rehearse; // a folder: no capture, a screenshot around every click instead
		this.rand = rng(seed);
		this.startRand = rng(seed ^ 0x5eed); // separate, so choosing a start never changes the motion
		this.reuseStart = start;
		this.track = []; // { t, x, y } rests and { t0, dur, points } moves, wall-clock seconds
		this.presses = []; // [t, down]
		this.keys = []; // [t, name, shown]: keycaps the encode draws at the bottom centre
		this.compress = []; // [start, end, targetSeconds]: stretches the encode speeds up (AI waiting)
		this.motion = []; // [startTs, endTs] windows where the cursor is moving
		this.pageMotion = []; // [startTs, endTs] windows where the page itself must be moving (drags, scrolls)
		this.markers = []; // [ts, label]
		this.rests = []; // [ts, kind, el] where the cursor came to rest
		this.warnings = []; // [ts, code, message]: rule breaks the guard rails caught
		this.hoverReveals = []; // { at, el }: moves to controls that were hidden until hover
		this.overlays = []; // stand-ins the encode draws: menus, file cards (lib/standins.mjs)
		this.shots = 0;
	}

	// ---- opening ----------------------------------------------------------------

	get headless() {
		return this.captureMode === 'headless';
	}

	async open(url) {
		const { width, height } = this.viewport;
		const headless = this.headless;
		// A throwaway profile with translation off: on a Mac whose language isn't English, Chromium
		// offers to translate every page, and the offer shows in the recording. (The Translate
		// feature flag alone stopped working in newer Chromium.)
		this.profile = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-recorder-profile-'));
		fs.mkdirSync(path.join(this.profile, 'Default'));
		fs.writeFileSync(path.join(this.profile, 'Default', 'Preferences'), JSON.stringify({
			translate: { enabled: false },
			translate_blocked_languages: ['en', 'da', 'de', 'fr', 'es', 'nl', 'sv', 'nb', 'pt', 'it', 'ja'],
			intl: { accept_languages: 'en-US,en' },
			browser: { has_seen_welcome_page: true },
		}));
		this.context = await chromium.launchPersistentContext(this.profile, {
			headless,
			channel: 'chromium',
			// Headless: the page is exactly the viewport, at 2x. On screen: the window is sized to fit.
			viewport: headless ? { width, height } : null,
			...(headless ? { deviceScaleFactor: 2 } : {}),
			locale: 'en-US',
			env: { ...process.env, LANG: 'en_US.UTF-8' },
			args: [
				'--force-device-scale-factor=2',
				...(headless ? [`--window-size=${width},${height}`] : [`--window-size=${width},${height + 87}`, '--window-position=0,0']),
				'--hide-scrollbars',
				'--lang=en-US',
				'--accept-lang=en-US',
				'--disable-features=Translate,TranslateUI,MediaRouter',
				'--disable-renderer-backgrounding',
				'--disable-backgrounding-occluded-windows',
				'--disable-background-timer-throttling',
				'--no-default-browser-check',
				'--no-first-run',
			],
		});
		this.browser = null;
		// Belt and braces: every page says "don't translate me".
		await this.context.addInitScript(() => {
			const mark = () => {
				document.documentElement?.setAttribute('translate', 'no');
				if (document.head && !document.querySelector('meta[name=google][content=notranslate]')) {
					const m = document.createElement('meta');
					m.name = 'google';
					m.content = 'notranslate';
					document.head.prepend(m);
				}
			};
			mark();
			document.addEventListener('DOMContentLoaded', mark);
		});
		if (this.site) await this.context.addCookies(this.site.authCookies());
		for (const p of this.context.pages().slice(1)) await p.close();
		this.page = this.context.pages()[0] || (await this.context.newPage());
		this._guardKeyboard();
		await this.page.goto(url, { waitUntil: 'load' });
		await this._fitWindow();
		return this.page;
	}

	// Chromium's window is taller than its viewport by its own UI, which varies by version: measure
	// and correct, rather than trust a constant.
	async _fitWindow() {
		const { width, height } = this.viewport;
		const measure = () => this.page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]);
		let vp = await measure();
		if (this.headless) {
			if (vp[0] !== width || vp[1] !== height || vp[2] !== 2) throw new Error(`The headless page is ${vp[0]} x ${vp[1]} at ${vp[2]}x, not ${width} x ${height} at 2x.`);
			return;
		}
		if (vp[0] !== width || vp[1] !== height) {
			const cdp = await this.context.newCDPSession(this.page);
			const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget');
			await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: 0, top: 0, width: bounds.width + width - vp[0], height: bounds.height + height - vp[1] } });
			await sleep(400);
			vp = await measure();
		}
		if (vp[0] !== width || vp[1] !== height || vp[2] !== 2) {
			throw new Error(`The page is ${vp[0]} x ${vp[1]} at ${vp[2]}x, not ${width} x ${height} at 2x. The window opens on the main display, which needs room for a ${width} x ${height + 125} point window at 2x (Retina). Make a larger display the main one, or choose “More Space” in System Settings → Displays; see /demo-setup.`);
		}
	}

	// Attach to the running WordPress Studio app instead of launching Chromium (AI demos).
	async attachStudio() {
		if (this.headless) throw new Error('The WordPress Studio app can only be recorded from the screen: headless capture records a web page. Use capture "region" for this clip (it needs Screen Recording permission; see /demo-setup).');
		const { browser, context, ui } = await connectStudio(this.studioPort);
		this.browser = browser;
		this.context = context;
		this.page = ui;
		this.studio = true;
		this._guardKeyboard();
		await frameWindow(ui, this.viewport.width, this.viewport.height);
		return ui;
	}

	// ---- setup helpers ------------------------------------------------------------------

	// Wait until the images in a page or frame have decoded (STANDARD, Interaction 6: nothing loads
	// on camera). Lazy images that never come into view would wait for ever: capped at `timeout`.
	async imagesReady(frame = this.page, { timeout = 5000 } = {}) {
		await frame.evaluate((ms) => Promise.race([
			Promise.all([...document.images].map((i) => {
				if (i.loading === 'lazy') i.loading = 'eager';
				return i.decode().catch(() => {});
			})),
			new Promise((r) => setTimeout(r, ms)),
		]), timeout).catch(() => {});
	}

	/**
	 * Frame the view: scroll so `target` (a Locator, in the page or the editor's canvas iframe) sits
	 * `top` px from the top of its scroller, and keep at it until it holds still, since fonts and
	 * images arriving late move things. The same framing every take keeps the cursor's path the same.
	 */
	async frame(target, { top = 40, timeout = 8000 } = {}) {
		await target.waitFor();
		const t0 = Date.now();
		let last = null;
		let still = 0;
		while (Date.now() - t0 < timeout) {
			const y = await target.evaluate((el, off) => {
				const r = el.getBoundingClientRect();
				let sc = el.parentElement;
				while (sc && sc !== el.ownerDocument.body && !(sc.scrollHeight > sc.clientHeight && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
				if (!sc || sc === el.ownerDocument.body) el.ownerDocument.defaultView.scrollBy(0, r.top - off);
				else sc.scrollTop += r.top - sc.getBoundingClientRect().top - off;
				return Math.round(el.getBoundingClientRect().top);
			}, top);
			still = last !== null && Math.abs(y - last) < 2 ? still + 1 : 0;
			last = y;
			if (still >= 3) return y;
			await sleep(250);
		}
		return last;
	}

	// ---- guard rails ----------------------------------------------------------------

	warn(code, message) {
		this.warnings.push([now(), code, message]);
		console.warn(`  rule: ${message}`);
	}

	// Typing that skips take.type() isn't at a human pace; Tab after typing a value isn't what a
	// person does (STANDARD, Interaction 2 and 3).
	_guardKeyboard() {
		const kb = this.page.keyboard;
		const press = kb.press.bind(kb);
		const type = kb.type.bind(kb);
		const insertText = kb.insertText.bind(kb);
		kb.press = async (key, opts) => {
			if (/^Tab$/i.test(key) && this._typedAt && now() - this._typedAt < 4) {
				this.warn('tab-after-type', 'Tab pressed right after typing a value. Type it and stop (STANDARD, Interaction 3).');
			}
			return press(key, opts);
		};
		kb.type = async (text, opts) => {
			if (!this._inType && String(text).length > 1) this.warn('instant-type', `Text typed without take.type(): "${String(text).slice(0, 30)}". Use take.type() for human rhythm.`);
			return type(text, opts);
		};
		kb.insertText = async (text) => {
			this.warn('paste', `Text inserted in one go: "${String(text).slice(0, 30)}". Fine only where a person would paste.`);
			return insertText(text);
		};
	}

	// ---- cursor -------------------------------------------------------------------

	async probe(points) {
		return this.page.evaluate(probePoints, points);
	}

	// Put the cursor somewhere without a move: the starting point, usually.
	async cursorAt(x, y) {
		this.track.push({ t: now(), x, y });
		await this.page.mouse.move(x, y);
		this.pos = [x, y];
		this._fixedStart = true;
	}

	// A random quiet point: nothing under it reacts to the pointer, and it's at least
	// START_CLEARANCE from `avoid` (the first target).
	async quietPoint(avoid = null) {
		const { width, height } = this.viewport;
		const cands = [];
		for (let i = 0; i < 240; i++) {
			const p = [START_MARGIN + this.startRand() * (width - 2 * START_MARGIN), START_MARGIN + this.startRand() * (height - 2 * START_MARGIN)].map(Math.round);
			if (!avoid || Math.hypot(p[0] - avoid[0], p[1] - avoid[1]) >= START_CLEARANCE) cands.push(p);
		}
		const kinds = await this.probe(cands);
		const i = kinds.findIndex((k) => k.kind === 'quiet');
		return i >= 0 ? cands[i] : null;
	}

	// Called by record.mjs after the clip's setup. A start from an earlier take wins; a clip that
	// placed the cursor itself keeps its choice; otherwise a random quiet point, which the first move
	// may still swap for one further from its target.
	async placeStart() {
		if (this.reuseStart) {
			await this.cursorAt(...this.reuseStart);
			this.cursorStart = { point: this.reuseStart, how: 'reused' };
			return;
		}
		if (this._fixedStart) {
			this.cursorStart = { point: this.pos, how: 'clip' };
			return;
		}
		const p = (await this.quietPoint()) || [Math.round(this.viewport.width * 0.82), Math.round(this.viewport.height * 0.12)];
		await this.cursorAt(...p);
		this._fixedStart = false;
		this._lazyStart = true;
		this.cursorStart = { point: p, how: 'random' };
	}

	// The cursor is drawn in post, so the start can still change at the first move: every rest
	// recorded so far moves to the new point, and the real mouse goes there too.
	async _settleStart(to) {
		this._lazyStart = false;
		const [x, y] = this.pos;
		if (Math.hypot(to[0] - x, to[1] - y) >= START_CLEARANCE) return;
		const p = await this.quietPoint(to);
		if (!p) return;
		for (const e of this.track) if ('t' in e) Object.assign(e, { x: p[0], y: p[1] });
		await this.page.mouse.move(p[0], p[1]);
		this.pos = p;
		this.cursorStart = { point: p, how: 'random' };
	}

	// Move the real (invisible) mouse somewhere harmless, without moving the drawn cursor. Use after
	// a click makes its target disappear (a menu item, say), so the real mouse doesn't end up hovering
	// whatever was underneath.
	async park(x, y) {
		await this.page.mouse.move(x, y);
	}

	async _animate(points, dur) {
		this.track.push({ t0: now(), dur: dur / 1000, points });
		await sleep(dur);
	}

	_press(down) {
		this.presses.push([now(), down]);
	}

	// A point inside the target, a little off-centre the way a hand lands.
	async pointOf(target, opts = {}) {
		return (await this._aim(target, opts)).point;
	}

	// Where to move for a target, and its box (null for a plain [x, y]).
	async _aim(target, { jitter = 0.18, offset = [0, 0] } = {}) {
		if (Array.isArray(target)) return { point: target, box: null };
		await target.scrollIntoViewIfNeeded?.({ timeout: 5000 }).catch(() => {});
		const box = await target.boundingBox();
		if (!box) throw new Error('Target has no bounding box (not visible?): ' + target);
		const jx = (this.rand() - 0.5) * 2 * jitter * Math.min(box.width, 60);
		const jy = (this.rand() - 0.5) * 2 * jitter * Math.min(box.height, 30);
		return { point: [box.x + box.width / 2 + jx + offset[0], box.y + box.height / 2 + jy + offset[1]], box };
	}

	// Is a control on the page but not visible yet (transparent, or visibility: hidden)? That's how
	// hover-revealed controls wait: a row's actions, a note's "Add reaction".
	async _hidden(target) {
		if (Array.isArray(target) || !target.evaluate) return false;
		return target
			.evaluate((el) => {
				let opacity = 1;
				for (let e = el; e; e = e.parentElement) {
					const cs = getComputedStyle(e);
					if (cs.visibility === 'hidden' || cs.display === 'none') return true;
					opacity *= +cs.opacity;
				}
				return opacity < 0.5;
			}, null, { timeout: 2000 })
			.catch(() => false);
	}

	async moveTo(target, opts = {}) {
		// A control that's hidden until hover (a note's "Add reaction", a row's actions) is noted, so the
		// review can look at how it appears on camera (STANDARD, Interaction 7).
		if (await this._hidden(target)) this.hoverReveals.push({ at: now(), el: String(target) });
		return this._moveTo(target, opts);
	}

	async _moveTo(target, opts = {}) {
		// Now and then a hand hesitates before it sets off.
		if (!opts.noHesitate && this.rand() < 0.28) await sleep(120 + this.rand() * 260);
		const { point: to } = await this._aim(target, opts);
		if (this._lazyStart) await this._settleStart(to);
		const from = this.pos || [this.viewport.width / 2, this.viewport.height / 2];
		// Not every move runs at the same pace.
		const speed = (opts.speed ?? 1) * (0.86 + this.rand() * 0.32);
		const { points, duration } = humanPath(from, to, this.rand, { ...opts, speed });
		const t0 = now();
		// Only the drawn cursor travels. The real mouse jumps to the target once the drawn cursor
		// arrives: real mouse events mid-move made the editor run hover handling on every block the
		// cursor crossed.
		await this._animate(points, duration);
		// `real: false`: only the drawn cursor moves (over a stand-in, which the page knows nothing of).
		if (opts.real !== false) await this.page.mouse.move(to[0], to[1]);
		this.motion.push([t0, now()]);
		this.pos = to;
		if (opts.real !== false && this._inFrame(to)) {
			const [k] = await this.probe([to]).catch(() => [{ kind: 'none' }]);
			this.rests.push([now(), k.kind, k.el]);
		}
		return to;
	}

	_inFrame([x, y]) {
		return x >= 0 && y >= 0 && x < this.viewport.width && y < this.viewport.height;
	}

	async click(target, opts = {}) {
		if (this.headless && target?.evaluate && (await target.evaluate((el) => el.tagName === 'SELECT', null, { timeout: 2000 }).catch(() => false))) {
			this.warn('native-menu', `Clicked a dropdown (${target}): its menu is drawn by the system, outside the page, so a headless recording can't show it. Use take.pickOption().`);
		}
		if (target) await this.moveTo(target, opts);
		await sleep(110 + this.rand() * 120); // the small settle before a click
		const shot = this.rehearse ? await this._shot('before') : null;
		this._press(true);
		await this.page.mouse.down();
		await sleep(70 + this.rand() * 40);
		await this.page.mouse.up();
		this._press(false);
		this.mark('click');
		if (shot) setTimeout(() => this._shot('after', shot).catch(() => {}), 900);
	}

	// Rehearsal screenshots: what the click hit, and the result 900 ms later.
	async _shot(when, n = ++this.shots) {
		const file = path.join(this.rehearse, `click${String(n).padStart(2, '0')}-${when}.png`);
		await this.page.screenshot({ path: file }).catch(() => {});
		return n;
	}

	// `rhythm: true` types like someone composing as they go: the pace drifts from word to word,
	// there's a small breath after punctuation, and now and then a pause before a word.
	async type(text, { cps = 11, rhythm = true } = {}) {
		const inField = await this._checkAnalog();
		this._inType = true;
		try {
			let pace = 1;
			for (const ch of text) {
				await this.page.keyboard.type(ch);
				let ms = (1000 / cps) * (0.6 + this.rand() * 0.8) * pace + (ch === ' ' ? 40 : 0);
				if (rhythm) {
					if (ch === ' ') {
						pace = Math.min(1.6, Math.max(0.65, pace * (0.8 + this.rand() * 0.4)));
						if (this.rand() < 0.07) ms += 220 + this.rand() * 380;
					}
					if (',:;'.includes(ch)) ms += 140 + this.rand() * 260;
					if ('.?!'.includes(ch)) ms += 260 + this.rand() * 420;
				}
				await sleep(ms);
			}
		} finally {
			this._inType = false;
		}
		if (inField) this._typedAt = now();
		this.mark('type');
	}

	// Typing into a number field that has a slider beside it breaks "use the analog control".
	async _checkAnalog() {
		const f = await this.page.evaluate(() => {
			let el = document.activeElement;
			while (el && /^(IFRAME|FRAME)$/.test(el.tagName)) {
				try {
					el = el.contentDocument.activeElement;
				} catch {
					break;
				}
			}
			if (!el) return null;
			const field = el.matches('input,textarea,[role=spinbutton],[role=textbox]');
			const numeric = el.matches('input[type=number],[role=spinbutton],[inputmode=numeric],[inputmode=decimal]');
			return { field, numeric, el };
		}).catch(() => null);
		if (f?.numeric) {
			const h = await this.page.evaluateHandle(() => {
				let el = document.activeElement;
				while (el && /^(IFRAME|FRAME)$/.test(el.tagName)) el = el.contentDocument?.activeElement;
				return el;
			});
			const slider = await h.evaluate(findSlider).catch(() => null);
			f.slider = !!slider;
			f.name = await h.evaluate((el) => el.getAttribute('aria-label') || el.labels?.[0]?.textContent.trim() || el.name || el.id || el.tagName).catch(() => 'a field');
		}
		if (!f) return false;
		if (f.slider) this.warn('analog', `Typed into "${f.name}", which has a slider. Use take.setValue() to drag it (STANDARD, Interaction 3).`);
		return f.field;
	}

	/**
	 * Set a value the way a person would: drag the slider or handle when the control has one,
	 * and type it otherwise, then stop (no Tab). `target` is the field, the slider or the control
	 * around them.
	 *   take.setValue(panel.getByLabel('Radius'), 24)
	 *   take.setValue(handle, 0.4, { dragTo: (v) => [x, y] })   // a custom handle: where v lands
	 */
	async setValue(target, value, { dragTo = null, duration } = {}) {
		if (dragTo) {
			const from = await this.pointOf(target, { jitter: 0.05 });
			await this.drag(from, dragTo(value), { duration: duration ?? 900 });
			this.mark('setValue');
			return;
		}
		const numeric = typeof value === 'number' || (String(value).trim() !== '' && !isNaN(+value));
		const handle = numeric ? await target.evaluateHandle(findSlider) : null;
		const slider = handle?.asElement() || null;
		if (!slider) {
			// No analog control: click the field, select what's there, type the value, stop.
			await this.click(target, { jitter: 0.1 });
			await sleep(150 + this.rand() * 150);
			await this.page.keyboard.press('Meta+A');
			await sleep(120 + this.rand() * 120);
			this._inType = true;
			try {
				for (const ch of String(value)) {
					await this.page.keyboard.type(ch);
					await sleep(90 + this.rand() * 110);
				}
			} finally {
				this._inType = false;
			}
			this._typedAt = now();
			this.mark('setValue');
			return;
		}
		const read = () => slider.evaluate((s) => {
			const r = s.getBoundingClientRect();
			const vertical = s.getAttribute('aria-orientation') === 'vertical';
			const num = (a, d) => (s.getAttribute(a) !== null && s.getAttribute(a) !== '' ? +s.getAttribute(a) : d);
			const min = s.type === 'range' ? +(s.min || 0) : num('aria-valuemin', 0);
			const max = s.type === 'range' ? +(s.max || 100) : num('aria-valuemax', 100);
			const val = s.type === 'range' ? +s.value : num('aria-valuenow', min);
			// The editor's canvas is an iframe: add the frame's offset.
			let ox = 0;
			let oy = 0;
			for (let w = s.ownerDocument.defaultView; w && w !== w.parent && w.frameElement; w = w.parent) {
				const fr = w.frameElement.getBoundingClientRect();
				ox += fr.left;
				oy += fr.top;
			}
			return { x: r.left + ox, y: r.top + oy, w: r.width, h: r.height, min, max, val, vertical };
		});
		const at = (s, v) => {
			const f = Math.max(0, Math.min(1, (v - s.min) / (s.max - s.min || 1)));
			// Native range thumbs stop half a thumb short of each end; 8 px is close for most.
			const inset = Math.min(8, s.w / 10);
			return s.vertical ? [s.x + s.w / 2, s.y + s.h - inset - f * (s.h - 2 * inset)] : [s.x + inset + f * (s.w - 2 * inset), s.y + s.h / 2];
		};
		let s = await read();
		const from = at(s, s.val);
		let to = at(s, value);
		await this.drag(from, to, { duration: duration ?? 700 + Math.min(900, Math.abs(to[0] - from[0]) * 3) });
		s = await read();
		if (s.val !== value) {
			// One small correction, the way a hand nudges a slider it overshot.
			const fix = at(s, value);
			const off = [fix[0] - at(s, s.val)[0], fix[1] - at(s, s.val)[1]];
			await this.pause(250);
			await this.drag(to, [to[0] + off[0], to[1] + off[1]], { duration: 350 });
			s = await read();
			if (s.val !== value) this.warn('setValue', `Slider landed on ${s.val}, not ${value}.`);
		}
		this.mark('setValue');
	}

	async wait(ms) {
		await sleep(ms);
	}

	// A hold that's never quite the same length: ±20%, and sometimes a little longer, capped at
	// 1.45 s so it never becomes dead time.
	async pause(ms) {
		let t = ms * (0.8 + this.rand() * 0.4);
		if (this.rand() < 0.2) t += 150 + this.rand() * 250;
		await sleep(Math.min(1450, t));
	}

	// Still "before" and "after" stretches for the editor (STANDARD, Start and end 1). record.mjs
	// runs these; clips don't.
	async stageStart() {
		await sleep(1900 + this.rand() * 300);
	}

	async stageEnd() {
		await sleep(2400 + this.rand() * 300);
	}

	/**
	 * A clean ending (STANDARD, Start and end 3). Run by record.mjs after the clip's steps unless
	 * the clip opts out with `cleanEnd: false`.
	 *   breadcrumb: one quiet click on the editor's root breadcrumb, to close a selection or toolbar
	 *   exit: 'auto' leaves the frame only if the cursor covers something; 'always'; 'never'
	 */
	async cleanEnd({ breadcrumb = false, exit = 'auto' } = {}) {
		if (breadcrumb) {
			const root = this.page.locator('.block-editor-block-breadcrumb').getByRole('button').first();
			if (await root.isVisible().catch(() => false)) {
				await this.click(root, { jitter: 0.1 });
				await this.pause(500);
				if (exit === 'auto') exit = 'always'; // it rests on a button now
			}
		}
		if (exit === 'never' || !this.pos) return;
		if (exit === 'auto') {
			const [k] = await this.probe([this.pos]).catch(() => [{ kind: 'interactive' }]);
			if (k.kind === 'quiet' || !this._inFrame(this.pos)) return;
		}
		const { width, height } = this.viewport;
		const out = [width + 60, Math.min(height - 40, Math.max(40, this.pos[1] + 120))];
		await this.moveTo(out, { noHesitate: true });
		// The real mouse leaves too, so nothing keeps a hover state.
		await this.page.mouse.move(out[0], out[1]).catch(() => {});
		this.mark('exit');
	}

	// Keycap overlays, drawn in the encode at the bottom centre. `name` is a sprite in
	// assets/keys/: shift, tab, enter, escape, cmd, option (tools/render-keys.mjs makes more).
	keyShow(name) {
		this.keys.push([now(), name, true]);
	}

	keyHide(name) {
		this.keys.push([now(), name, false]);
	}

	// Press a key and show it. The keycap stays up a moment after the press, so it can be read.
	async tapKey(key, name = key.toLowerCase(), { hold = 700 } = {}) {
		this.keyShow(name);
		await sleep(90);
		await this.page.keyboard.press(key);
		await sleep(hold);
		this.keyHide(name);
	}

	// Scroll with the wheel, the way a hand does: the cursor goes over the area first (if `at` is
	// given), then a few eased flicks.
	async wheel(dy, { at = null, duration = 700 } = {}) {
		if (at) await this.moveTo(at);
		await sleep(120 + this.rand() * 120);
		const t0 = now();
		const steps = Math.max(6, Math.round(duration / 16));
		let done = 0;
		for (let i = 1; i <= steps; i++) {
			const u = i / steps;
			const e = u * u * (3 - 2 * u);
			const target = Math.round(dy * e);
			await this.page.mouse.wheel(0, target - done);
			done = target;
			await sleep(duration / steps);
		}
		this.pageMotion.push([t0, now()]);
		this.mark('scroll');
	}

	// A freehand stroke with the button held: a sketch with a Draw tool, say. `path(u)` gives the
	// point at u in [0, 1]. Real mouse moves go every 16 ms, so the stroke keeps up with the cursor.
	async sketch(path, { duration = 1600 } = {}) {
		const start = path(0);
		await this.moveTo(start);
		await sleep(140 + this.rand() * 120);
		this._press(true);
		await this.page.mouse.down();
		const pts = [];
		const n = Math.ceil(duration / 8);
		for (let i = 0; i <= n; i++) pts.push(path(i / n));
		const t0 = Date.now();
		const anim = this._animate(pts, duration);
		while (Date.now() - t0 < duration) {
			await sleep(16);
			const [x, y] = path(Math.min(1, (Date.now() - t0) / duration));
			await this.page.mouse.move(x, y);
		}
		await anim;
		const end = path(1);
		await this.page.mouse.move(end[0], end[1]);
		this.motion.push([t0 / 1000, now()]);
		this.pageMotion.push([t0 / 1000, now()]);
		await sleep(60);
		await this.page.mouse.up();
		this._press(false);
		this.pos = end;
		this.mark('sketch');
	}

	// Drag from one point to another at a slow, even hand speed, with real mouse events throughout
	// (the app needs them), and the drawn cursor following the same path.
	async drag(from, to, { duration = 1400, pauseAt = null, pauseMs = 300 } = {}) {
		from = await this.pointOf(from, { jitter: 0.05 });
		to = await this.pointOf(to, { jitter: 0 });
		await this.moveTo(from, { jitter: 0 });
		await sleep(120 + this.rand() * 120);
		this._press(true);
		await this.page.mouse.down();
		const point = (u) => {
			const e = u * u * (3 - 2 * u); // ease in and out
			return [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e + Math.sin(u * Math.PI) * 1.2];
		};
		const segments = pauseAt === null ? [[0, 1]] : [[0, pauseAt], [pauseAt, 1]];
		for (let s = 0; s < segments.length; s++) {
			const [u0, u1] = segments[s];
			const segMs = duration * (u1 - u0);
			const pts = [];
			for (let i = 0; i <= Math.ceil(segMs / 8); i++) pts.push(point(u0 + (u1 - u0) * (i / Math.ceil(segMs / 8))));
			const t0 = Date.now();
			const anim = this._animate(pts, segMs);
			while (Date.now() - t0 < segMs) {
				await sleep(16);
				const k = Math.min(1, (Date.now() - t0) / segMs);
				const [x, y] = point(u0 + (u1 - u0) * k);
				await this.page.mouse.move(x, y);
			}
			await anim;
			const [x, y] = point(u1);
			await this.page.mouse.move(x, y);
			this.motion.push([t0 / 1000, now()]);
			this.pageMotion.push([t0 / 1000, now()]);
			if (s < segments.length - 1) await sleep(pauseMs);
		}
		await this.page.mouse.up();
		this._press(false);
		this.pos = to;
		this.mark('drag');
	}

	// ---- stand-ins ------------------------------------------------------------------
	// What the system draws outside the page (a dropdown's menu, a file picker, a file dragged in)
	// is drawn by the encode instead, abstract and in the keycaps' style (lib/standins.mjs). Each one
	// is listed in the review, so it's never passed off as the real thing.

	async _textWidths(texts) {
		return this.page.evaluate(([font, list]) => {
			const c = document.createElement('canvas').getContext('2d');
			c.font = font;
			return list.map((t) => c.measureText(t).width);
		}, [FONT, texts]);
	}

	// A point on a stand-in's row, where a hand would land: toward the text, not dead centre.
	_rowPoint(r) {
		return [Math.round(r.x + Math.min(r.w * 0.45, 40 + this.rand() * 70)), Math.round(r.y + r.h / 2 + (this.rand() - 0.5) * 8)];
	}

	// A drawn click: the cursor presses, the page gets nothing.
	async _drawnClick() {
		await sleep(110 + this.rand() * 120);
		this._press(true);
		await sleep(70 + this.rand() * 40);
		this._press(false);
		this.mark('click');
	}

	// Pick from a choice of rows on a drawn menu: the menu appears, the cursor goes to the row and
	// clicks, the menu fades. Returns the overlay; `apply` runs at the click.
	async _menu({ anchor, items, chosen, icon = false, what, apply, pause = 520 }) {
		const widths = await this._textWidths(items);
		const { box, rows } = menuLayout({ anchor, widths, viewport: this.viewport, icon, minWidth: anchor ? undefined : 360 });
		const ov = { kind: 'menu', t0: now(), t1: null, box, rows, items, icon, chosen, clickAt: null, what };
		this.overlays.push(ov);
		await this.pause(pause);
		const p = this._rowPoint(rows[chosen]);
		await this._moveTo(p, { real: false });
		await sleep(110 + this.rand() * 120);
		this._press(true);
		ov.clickAt = now();
		await sleep(70 + this.rand() * 40);
		this._press(false);
		this.mark('click');
		await apply?.();
		await sleep(160 + this.rand() * 80); // the chosen row stays lit a moment
		ov.t1 = now();
		// The real mouse joins the drawn cursor once the menu has gone.
		await sleep(180);
		await this.page.mouse.move(p[0], p[1]);
		return ov;
	}

	/**
	 * Choose an option in a native dropdown (<select>). Its real menu is drawn by the system,
	 * outside the page, so a drawn stand-in shows the options instead; the page gets the real
	 * choice (input and change events). `value` is the option's value or its label.
	 *   await take.pickOption(page.getByLabel('Visibility'), 'Team only')
	 */
	async pickOption(select, value, { pause } = {}) {
		const info = await select.evaluate((el) => ({
			tag: el.tagName,
			options: el.tagName === 'SELECT' ? [...el.options].map((o) => ({ label: (o.label || o.textContent).trim(), value: o.value, disabled: o.disabled })) : [],
			name: el.getAttribute('aria-label') || el.labels?.[0]?.textContent.trim() || el.name || el.id || 'a dropdown',
		}));
		if (info.tag !== 'SELECT') throw new Error(`pickOption() is for a native <select>; ${select} is a <${info.tag.toLowerCase()}>. Click a custom dropdown like any control.`);
		const chosen = info.options.findIndex((o) => o.value === String(value) || o.label === String(value));
		if (chosen < 0) throw new Error(`No option "${value}" in ${info.name}: ${info.options.map((o) => o.label).join(', ')}`);
		await this.moveTo(select, { jitter: 0.12 });
		await this._drawnClick();
		await select.focus().catch(() => {});
		const anchor = await select.boundingBox();
		await this._menu({
			anchor,
			items: info.options.map((o) => o.label),
			chosen,
			what: `the menu of the "${info.name}" dropdown`,
			apply: () => select.selectOption(info.options[chosen].value),
			pause,
		});
		this.mark('pickOption');
	}

	/**
	 * Choose a file through a file picker: the clip clicks what opens it, a drawn picker lists the
	 * files, the cursor picks one. The page gets the real file. `others` are names listed beside it.
	 *   await take.chooseFile(page.getByRole('button', { name: 'Upload' }), 'site/files/cover.jpg', { others: ['notes.txt'] })
	 */
	async chooseFile(trigger, file, { others = [], pause } = {}) {
		const name = path.basename(file);
		const items = [...new Set([...others, name])].sort((a, b) => a.localeCompare(b));
		const chooser = this.page.waitForEvent('filechooser', { timeout: 8000 });
		await this.click(trigger);
		const fc = await chooser;
		await this._menu({ anchor: null, items, chosen: items.indexOf(name), icon: true, what: `a file picker (${name})`, apply: () => fc.setFiles(file), pause });
		this.mark('chooseFile');
	}

	/**
	 * Drag a file in from outside the page and drop it on `target`: the cursor leaves the frame,
	 * comes back holding a drawn file card, and drops it. The page gets real drag events with the
	 * file (dragenter, dragover along the way, drop). It leaves through the edge nearest the target
	 * (left, right or bottom: files come from beside or below, never through the top), or `from`.
	 *   await take.dropFile(page.locator('.drop-zone'), 'site/files/cover.jpg')
	 */
	async dropFile(target, file, { from = 'auto', hover = 450 } = {}) {
		const name = path.basename(file);
		const ext = path.extname(name).slice(1).toLowerCase();
		const mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json', mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', zip: 'application/zip' }[ext] || 'application/octet-stream';
		await this.page.evaluate(([b64, n, type]) => {
			const bin = atob(b64);
			const u = new Uint8Array(bin.length);
			for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
			const dt = new DataTransfer();
			dt.items.add(new File([u], n, { type }));
			window.__demoDrag = { dt, el: null };
		}, [fs.readFileSync(file).toString('base64'), name, mime]);
		const fire = (p, type) => this.page.evaluate(dragEvent, [p, type]).catch(() => null);
		const { width, height } = this.viewport;
		const to = await this.pointOf(target, { jitter: 0.1 });
		if (from === 'auto') from = [['left', to[0]], ['right', width - to[0]], ['bottom', height - to[1]]].sort((a, b) => a[1] - b[1])[0][0];
		// Well outside the frame, level with the target, so nothing of the cursor shows while it's away.
		const OUT = 140;
		const out = from === 'left' ? [-OUT, to[1]] : from === 'bottom' ? [to[0], height + OUT] : from === 'top' ? [to[0], -OUT] : [width + OUT, to[1]];
		// Off to fetch the file: the hand leaves the frame, picks it up, and comes back holding it.
		await this._moveTo(out, { real: false, noHesitate: true });
		await sleep(380 + this.rand() * 260);
		this._press(true);
		// The card hangs centred under the pointer, as if held, so it never leads the cursor in.
		const card = cardLayout((await this._textWidths([name]))[0]);
		const ov = { kind: 'file', t0: now(), t1: null, name, w: card.w, h: card.h, follow: [-Math.round(card.w / 2), 22], what: `a file dragged in from outside the page (${name})` };
		this.overlays.push(ov);
		await sleep(160);
		// Drag events follow the drawn cursor while it's over the page, so drop zones light up on cue.
		let moving = true;
		const tracker = (async () => {
			while (moving) {
				await sleep(60);
				const p = this._drawnPos();
				if (p && this._inFrame(p)) await fire(p, 'dragover');
			}
		})();
		await this._moveTo(to, { real: false, noHesitate: true, speed: 0.85 });
		moving = false;
		await tracker;
		await fire(to, 'dragover');
		await sleep(hover);
		await fire(to, 'drop');
		this._press(false);
		ov.t1 = now();
		this.mark('drop');
		await sleep(200);
		await this.page.mouse.move(to[0], to[1]);
		this.mark('dropFile');
	}

	// Where the drawn cursor is right now, from the track (it can be mid-move).
	_drawnPos() {
		const T = now();
		let pos = null;
		for (const e of this.track) {
			if ('t' in e) {
				if (e.t > T) break;
				pos = [e.x, e.y];
			} else {
				if (e.t0 > T) break;
				const k = e.dur > 0 ? Math.min(1, (T - e.t0) / e.dur) : 1;
				pos = e.points[Math.min(e.points.length - 1, Math.round(k * (e.points.length - 1)))];
			}
		}
		return pos;
	}

	// Mark a stretch (usually the AI working) that the encode plays back faster, so it lasts about
	// `targetSeconds` in the clip (STANDARD, AI demos 2).
	compressFrom() {
		this._compressStart = now();
	}

	compressTo(targetSeconds) {
		this.compress.push([this._compressStart, now(), targetSeconds]);
		this.mark('compressed');
	}

	mark(label) {
		this.markers.push([now(), label]);
	}

	// ---- capture --------------------------------------------------------------------

	async startCapture(dir) {
		fs.rmSync(dir, { recursive: true, force: true });
		fs.mkdirSync(dir, { recursive: true });
		this.dir = dir;
		if (this.rehearse) {
			this.startTs = now();
			this.mark('start');
			return;
		}
		if (this.headless) {
			this.cast = new Screencast(this.context, this.page, dir, this.viewport);
			await this.cast.start();
			await sleep(150);
			this.startTs = now();
			this.mark('start');
			return;
		}
		const useWindow = this.captureMode === 'window';
		if (!useWindow) {
			// Region capture records whatever is on top, so our window must be.
			if (this.studio) {
				execFileSync('osascript', ['-e', 'tell application "Studio" to activate']);
				await sleep(600);
			} else {
				await this.page.bringToFront();
			}
		}
		const win = useWindow ? await windowSpec(this.page, { studio: this.studio }) : null;
		let restoreTitle = null;
		if (win?.token) {
			restoreTitle = await this.page.evaluate((t) => {
				const old = document.title;
				document.title = t;
				return old;
			}, win.token);
			await sleep(300); // let macOS see the new window title
		}
		this.screen = new ScreenCapture(await contentRect(this.page), path.join(dir, 'capture.mov'), win);
		await this.screen.start();
		if (restoreTitle !== null) await this.page.evaluate((t) => (document.title = t), restoreTitle);
		// Let a few frames of the still "before" state land first.
		await sleep(150);
		this.startTs = now();
		this.mark('start');
	}

	async stopCapture() {
		this.mark('end');
		this.endTs = now();
		let frames = [];
		let dropped = 0;
		if (!this.rehearse) {
			await sleep(100);
			const r = this.headless ? await this.cast.stop(this.endTs) : await this.screen.stop();
			frames = r.frames.map((ts) => ({ ts }));
			dropped = r.dropped;
		}
		const end = this.pos && this._inFrame(this.pos) ? (await this.probe([this.pos]).catch(() => [{ kind: 'none' }]))[0] : { kind: 'out' };
		const meta = {
			version: 1,
			file: this.headless ? 'frames.ffconcat' : 'capture.mov',
			frames,
			dropped,
			start: this.startTs,
			end: this.endTs,
			seed: this.seed,
			cursorStart: this.cursorStart,
			endState: { pos: this.pos, kind: end.kind, el: end.el },
			motion: this.motion,
			pageMotion: this.pageMotion,
			markers: this.markers,
			rests: this.rests,
			warnings: this.warnings,
			hoverReveals: this.hoverReveals,
			overlays: this.overlays,
			standIns: describeStandIns(this.overlays),
			cursor: { track: this.track, presses: this.presses },
			keys: this.keys,
			compress: this.compress,
			viewport: this.viewport,
			capture: this.captureMode,
		};
		fs.writeFileSync(path.join(this.dir, 'take.json'), JSON.stringify(meta, null, 1));
		return meta;
	}

	async close() {
		// For Studio this only disconnects; the app keeps running.
		if (this.browser) await this.browser.close().catch(() => {});
		else await this.context?.close().catch(() => {});
		if (this.profile) fs.rmSync(this.profile, { recursive: true, force: true });
	}
}
