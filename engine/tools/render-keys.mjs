// Renders the keycap sprites the encode draws at the bottom centre of a clip, in the style of
// Screen Studio's keyboard display: a dark rounded key, the symbol top left, the name bottom left
// (or one big centred character for letter keys). At 2x. Run: node tools/render-keys.mjs
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const KEYS = {
	shift: { symbol: '⇧', label: 'shift', width: 132 },
	tab: { symbol: '⇥', label: 'tab', width: 118 },
	enter: { symbol: '↩', label: 'return', width: 132 },
	escape: { symbol: '', label: 'esc', width: 104 },
	cmd: { symbol: '⌘', label: 'command', width: 132 },
	option: { symbol: '⌥', label: 'option', width: 118 },
};
const PAD = 18; // room for the shadow
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 2 });
for (const [name, k] of Object.entries(KEYS)) {
	const w = k.width;
	const h = 104;
	await p.setViewportSize({ width: w + PAD * 2, height: h + PAD * 2 });
	await p.setContent(`<html><body style="margin:0;background:transparent">
		<div style="position:absolute;left:${PAD}px;top:${PAD - 4}px;width:${w}px;height:${h}px;box-sizing:border-box;border-radius:15px;
			background:linear-gradient(#2e2e2e,#232323);box-shadow:0 6px 14px rgba(0,0,0,.35),0 1px 2px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);
			font-family:-apple-system,'SF Pro Text','Helvetica Neue',sans-serif;color:#fff;-webkit-font-smoothing:antialiased">
			<div style="position:absolute;left:15px;top:12px;font-size:30px;line-height:1">${k.symbol}</div>
			<div style="position:absolute;left:15px;bottom:13px;font-size:21px;font-weight:500;line-height:1;letter-spacing:.1px">${k.label}</div>
		</div></body></html>`);
	await p.screenshot({ path: path.join(HERE, '../assets/keys', `${name}.png`), omitBackground: true });
}
await b.close();
console.log('keys:', Object.keys(KEYS).join(', '));
