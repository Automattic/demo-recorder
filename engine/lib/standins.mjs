// Stand-ins: drawn, deliberately abstract versions of what the system draws outside the page
// (a dropdown's menu, a file picker, a file dragged in from the desktop). They share the keycaps'
// look: dark, rounded, white text, plain. They read as part of the demo, not as an imitation of
// any operating system, so a clip stays timeless and OS-agnostic.
//
// Like the cursor and the keycaps they're drawn in post: the take records where each one is and
// when; the encode renders the sprites once and blends them under the cursor. The layout here is
// fixed arithmetic (text widths measured in the page), so where the take aims the cursor and
// where the encode draws the rows always agree.
import { execFileSync } from 'node:child_process';
import { ffmpegBin } from './ff.mjs';

// CSS px. The type size sits between the keycaps' label (21 px) and ordinary UI text.
export const FONT_FAMILY = "-apple-system, 'SF Pro Text', 'Helvetica Neue', sans-serif";
export const FONT = `500 19px ${FONT_FAMILY}`;
export const ROW_H = 44;
const PANEL_PAD = 7; // panel edge to row
const ROW_PAD_X = 16; // row edge to text
const ICON_W = 20;
const ICON_GAP = 12;
const GAP = 8; // anchor to menu
const EDGE = 16; // keep this far inside the frame
const MIN_W = 180;
const MAX_W = 560;
export const CARD_H = 56;
export const SHADOW = 24; // sprite margin for the shadow, CSS px

export const FADE_IN = 0.12;
export const FADE_OUT = 0.18;

// A menu's box and rows, in viewport CSS px.
//   anchor: the control's box (the menu opens below it, or above when there's no room), or null to centre it
//   widths: each item's text width; icon: rows start with a file icon
export function menuLayout({ anchor = null, widths, viewport, icon = false, minWidth = MIN_W }) {
	const textW = Math.max(0, ...widths);
	const inner = ROW_PAD_X * 2 + (icon ? ICON_W + ICON_GAP : 0) + Math.ceil(textW);
	const w = Math.round(Math.min(MAX_W, Math.max(minWidth, anchor ? anchor.width : 0, inner + PANEL_PAD * 2)));
	const h = PANEL_PAD * 2 + widths.length * ROW_H;
	let x;
	let y;
	if (anchor) {
		x = anchor.x;
		y = anchor.y + anchor.height + GAP;
		if (y + h > viewport.height - EDGE && anchor.y - GAP - h >= EDGE) y = anchor.y - GAP - h;
	} else {
		x = (viewport.width - w) / 2;
		y = (viewport.height - h) / 2;
	}
	x = Math.round(Math.max(EDGE, Math.min(viewport.width - EDGE - w, x)));
	y = Math.round(Math.max(EDGE, Math.min(viewport.height - EDGE - h, y)));
	const rows = widths.map((_, i) => ({ x: x + PANEL_PAD, y: y + PANEL_PAD + i * ROW_H, w: w - PANEL_PAD * 2, h: ROW_H }));
	return { box: { x, y, w, h }, rows };
}

// A file card that travels with the cursor: icon and name.
export function cardLayout(textWidth) {
	return { w: Math.round(Math.min(MAX_W, 20 + ICON_W + ICON_GAP + Math.ceil(textWidth) + 22)), h: CARD_H };
}

// The row under a point, or -1.
export function rowAt(rows, p) {
	if (!p) return -1;
	return rows.findIndex((r) => p[0] >= r.x && p[0] < r.x + r.w && p[1] >= r.y && p[1] < r.y + r.h);
}

// How opaque a stand-in is at take time T.
export function alphaAt(ov, T) {
	if (T < ov.t0) return 0;
	let a = Math.min(1, (T - ov.t0) / FADE_IN);
	if (ov.t1 != null && T > ov.t1) a *= Math.max(0, 1 - (T - ov.t1) / FADE_OUT);
	return a;
}

// Which row is lit at T: the one under the cursor, and the chosen one from its click on.
export function litRow(ov, T, cursor) {
	if (ov.clickAt != null && T >= ov.clickAt) return ov.chosen;
	return rowAt(ov.rows, cursor);
}

// ---- rendering (encode time) ----------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// A plain document outline: a page with a folded corner. Generic on purpose.
const FILE_ICON = `<svg width="${ICON_W}" height="24" viewBox="0 0 20 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"><path d="M3 1.5h9l5.5 5.5v15.5H3z"/><path d="M12 1.5V7h5.5"/></svg>`;

const PANEL_CSS = `position:absolute;box-sizing:border-box;border-radius:15px;background:linear-gradient(#2e2e2e,#232323);
	box-shadow:0 6px 14px rgba(0,0,0,.35),0 1px 2px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);
	color:#fff;font:${FONT};-webkit-font-smoothing:antialiased;letter-spacing:.1px`;

function menuHtml(ov, lit) {
	const { box, rows } = ov;
	const rowsHtml = rows.map((r, i) => `<div style="position:absolute;left:${r.x - box.x}px;top:${r.y - box.y}px;width:${r.w}px;height:${r.h}px;border-radius:9px;
		${i === lit ? 'background:rgba(255,255,255,.17);' : ''}display:flex;align-items:center;padding:0 ${ROW_PAD_X}px;box-sizing:border-box;white-space:nowrap;overflow:hidden">
		${ov.icon ? `<span style="display:flex;margin-right:${ICON_GAP}px">${FILE_ICON}</span>` : ''}<span style="overflow:hidden;text-overflow:ellipsis">${esc(ov.items[i])}</span></div>`).join('');
	return `<div style="${PANEL_CSS};left:${SHADOW}px;top:${SHADOW - 4}px;width:${box.w}px;height:${box.h}px">${rowsHtml}</div>`;
}

function cardHtml(ov) {
	return `<div style="${PANEL_CSS};left:${SHADOW}px;top:${SHADOW - 4}px;width:${ov.w}px;height:${ov.h}px;display:flex;align-items:center;padding:0 22px 0 20px;white-space:nowrap">
		<span style="display:flex;margin-right:${ICON_GAP}px">${FILE_ICON}</span><span>${esc(ov.name)}</span></div>`;
}

const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

function decode(png) {
	const [w, h] = pngSize(png);
	const buf = execFileSync(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-f', 'png_pipe', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: png, maxBuffer: 1 << 28 });
	return { buf, w, h };
}

// Every sprite a take's stand-ins need, keyed by overlay index: menus get one per lit row (and one
// with none lit), a file card gets one. Rendered at 2x by a headless Chromium.
export async function renderStandIns(overlays) {
	const sprites = new Map();
	if (!overlays?.length) return sprites;
	const { chromium } = await import('playwright');
	const browser = await chromium.launch({ channel: 'chromium', args: ['--force-device-scale-factor=2'] });
	try {
		// One page size for every sprite, cropped per shot: the first screenshot after a resize can
		// catch the old size's frame, which came out as a sprite cut in two.
		const sizes = overlays.map((ov) => (ov.kind === 'menu' ? [ov.box.w, ov.box.h] : [ov.w, ov.h]));
		const page = await browser.newPage({
			deviceScaleFactor: 2,
			viewport: { width: Math.max(...sizes.map((s) => s[0])) + SHADOW * 2, height: Math.max(...sizes.map((s) => s[1])) + SHADOW * 2 },
		});
		const shoot = async (w, h, html) => {
			await page.setContent(`<html><body style="margin:0;background:transparent">${html}</body></html>`);
			await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
			return decode(await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: w + SHADOW * 2, height: h + SHADOW * 2 } }));
		};
		for (const [i, ov] of overlays.entries()) {
			if (ov.kind === 'menu') {
				const v = { none: await shoot(ov.box.w, ov.box.h, menuHtml(ov, -1)) };
				for (let r = 0; r < ov.rows.length; r++) v[r] = await shoot(ov.box.w, ov.box.h, menuHtml(ov, r));
				sprites.set(i, v);
			} else if (ov.kind === 'file') {
				sprites.set(i, { card: await shoot(ov.w, ov.h, cardHtml(ov)) });
			}
		}
	} finally {
		await browser.close();
	}
	return sprites;
}

// Draw the stand-ins showing at T onto an RGB frame (2x). `blend` is the encode's sprite blender.
export function drawStandIns(frame, W, H, overlays, sprites, T, cursor, blend) {
	for (const [i, ov] of (overlays || []).entries()) {
		const a = alphaAt(ov, T);
		if (a <= 0) continue;
		const v = sprites.get(i);
		if (!v) continue;
		if (ov.kind === 'menu') {
			const lit = litRow(ov, T, cursor);
			blend(frame, W, H, v[lit] ?? v.none, Math.round((ov.box.x - SHADOW) * 2), Math.round((ov.box.y - SHADOW) * 2), a);
		} else if (ov.kind === 'file' && cursor) {
			blend(frame, W, H, v.card, Math.round((cursor[0] + ov.follow[0] - SHADOW) * 2), Math.round((cursor[1] + ov.follow[1] - SHADOW) * 2), a);
		}
	}
}

// For the review: what was drawn, and when.
export function describeStandIns(overlays) {
	return (overlays || []).map((ov) => ({ at: ov.t0, what: ov.what }));
}
