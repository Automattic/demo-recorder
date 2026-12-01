#!/usr/bin/env node
// Exploration (the "validate" step): look at a page the way a clip will see it, before writing or
// recording the clip. Headless, at the project's viewport and 2x, logged in on WordPress projects.
//
//   ./demo shot <path-or-url> [name] [options]
//     --full             the whole page, not just the viewport
//     --aria [selector]  print the accessibility tree (roles and names: stable selectors)
//     --boxes <selector> print each match's text and box, in viewport px
//     --wait <selector>  wait for this before the screenshot
//     --click <selector> click this first (repeatable), e.g. to open a panel
//     --anon             don't log in
// Screenshots go to out/_explore/<name>.png.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { loadProject, viewportFor } from './lib/config.mjs';
import { WordPressSite } from './lib/wordpress.mjs';

const args = process.argv.slice(2);
const VALUED = ['--aria', '--boxes', '--wait', '--click', '--aspect'];
const pos = args.filter((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
const all = (k) => args.flatMap((a, i) => (a === k && args[i + 1] && !args[i + 1].startsWith('--') ? [args[i + 1]] : []));
const opt = (k) => all(k)[0];
if (!pos[0]) {
	console.error('Usage: shot.mjs <path-or-url> [name] [--full] [--aria [selector]] [--boxes selector] [--wait selector] [--click selector] [--anon]');
	process.exit(1);
}

const { root, config } = loadProject();
const viewport = viewportFor(opt('--aspect') || config.aspect);
const url = /^https?:|^file:/.test(pos[0]) ? pos[0] : config.url + (pos[0].startsWith('/') ? '' : '/') + pos[0];
const name = pos[1] || pos[0].replace(/^https?:\/\/[^/]+/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
const dir = path.join(root, 'out', '_explore');
fs.mkdirSync(dir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'en-US' });
if (config.kind === 'wordpress' && !args.includes('--anon')) {
	const site = new WordPressSite(config.site, config.url);
	site.ensureRunning();
	await context.addCookies(site.authCookies());
}
const page = await context.newPage();
page.setDefaultTimeout(20000);
setTimeout(() => {
	console.error('shot: gave up after 90 s');
	process.exit(1);
}, 90000).unref();
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
if (opt('--wait')) await page.locator(opt('--wait')).first().waitFor({ timeout: 20000 });
await page.waitForTimeout(1200);
for (const sel of all('--click')) {
	await page.locator(sel).first().click();
	await page.waitForTimeout(700);
}
if (args.includes('--full')) {
	// Headless Chromium doesn't paint off-screen images in a full-page shot until they've been in view.
	const h = await page.evaluate(() => document.documentElement.scrollHeight);
	for (let y = 0; y < h; y += 600) {
		await page.evaluate((y) => window.scrollTo(0, y), y);
		await page.waitForTimeout(120);
	}
	await page.evaluate(() => window.scrollTo(0, 0));
}
// Lazy images that never come into view never decode: wait a few seconds at most.
await page.evaluate(() => Promise.race([Promise.all([...document.images].map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 3000))]));
const file = path.join(dir, `${name}.png`);
await page.screenshot({ path: file, fullPage: args.includes('--full') });
console.log(`screenshot: ${path.relative(root, file)}`);

if (args.includes('--aria')) {
	const within = opt('--aria');
	console.log(await page.locator(within || 'body').first().ariaSnapshot());
}
if (opt('--boxes')) {
	// Also looks inside the block editor's canvas iframe.
	for (const frame of page.frames()) {
		const found = await frame.locator(opt('--boxes')).evaluateAll((els) => els.map((e) => {
			const r = e.getBoundingClientRect();
			let ox = 0;
			let oy = 0;
			if (window.frameElement) {
				const f = window.frameElement.getBoundingClientRect();
				ox = f.left;
				oy = f.top;
			}
			return { text: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 60), x: Math.round(r.x + ox), y: Math.round(r.y + oy), w: Math.round(r.width), h: Math.round(r.height), visible: r.width > 0 && r.height > 0 };
		})).catch(() => []);
		for (const f of found) console.log(`${frame === page.mainFrame() ? '' : `[${frame.name() || 'frame'}] `}${JSON.stringify(f)}`);
	}
}
await browser.close();
