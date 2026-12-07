// A demo project's settings: demo.config.json, found by walking up from the current folder.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CONFIG_FILE = 'demo.config.json';

// Both shapes share a height, so text is the same size in a 16:9 and a 4:3 clip (STANDARD, Capture 2).
export const VIEWPORTS = {
	'16:9': { width: 1728, height: 972 },
	'4:3': { width: 1296, height: 972 },
};

// Targets, not limits: the length check only ever reports a note.
export const DEFAULT_LENGTH = { standard: [15, 30], big: [45, 60], ai: [30, 45] };

export const DEFAULTS = {
	kind: 'web', // 'web' or 'wordpress'
	url: 'http://localhost:8881',
	aspect: '16:9',
	// 'region' (STANDARD, Capture 6: hands off during takes), 'window' (only our window, so the person
	// can keep working), or 'headless' (Chromium's own frames: no screen or permission, web pages only)
	capture: 'region',
	headlessFallback: true, // record headless when screen capture can't run here (and say so)
	takes: 2,
	length: DEFAULT_LENGTH,
	site: null, // WordPress: { path, user, theme, wp, cli }
	studioApp: { debugPort: 9333 },
};

export const expandHome = (p) => (typeof p === 'string' && p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);

export function findProjectRoot(from = process.cwd()) {
	let dir = path.resolve(from);
	for (;;) {
		if (fs.existsSync(path.join(dir, CONFIG_FILE))) return dir;
		const up = path.dirname(dir);
		if (up === dir) return null;
		dir = up;
	}
}

export function loadProject(from = process.cwd()) {
	const root = findProjectRoot(from);
	if (!root) {
		throw new Error(`No ${CONFIG_FILE} here or in any folder above ${from}. Start a demo project with /demo-new.`);
	}
	const raw = JSON.parse(fs.readFileSync(path.join(root, CONFIG_FILE), 'utf8'));
	return { root, config: normalise(raw) };
}

export function normalise(raw) {
	const c = { ...DEFAULTS, ...raw };
	c.length = { ...DEFAULT_LENGTH, ...(raw.length || {}) };
	c.studioApp = { ...DEFAULTS.studioApp, ...(raw.studioApp || {}) };
	if (!VIEWPORTS[c.aspect]) throw new Error(`aspect must be one of ${Object.keys(VIEWPORTS).join(', ')}, not ${c.aspect}`);
	if (!['window', 'region', 'headless'].includes(c.capture)) throw new Error(`capture must be "region", "window" or "headless", not ${c.capture}`);
	if (c.kind === 'wordpress') {
		if (!c.site?.path) throw new Error('A WordPress project needs site.path in demo.config.json (the Studio site folder).');
		c.site = { user: 'admin', cli: ['studio', 'wp'], ...c.site, path: expandHome(c.site.path) };
		// No url: ask Studio which port the site has.
		if (!raw.url && c.site.cli[0] === 'studio') c.url = studioUrl(c.site.path) || c.url;
	}
	c.url = String(c.url).replace(/\/$/, '');
	return c;
}

export function studioUrl(sitePath) {
	try {
		const out = execFileSync('studio', ['status', '--format', 'json'], { cwd: sitePath, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 });
		return JSON.parse(out.slice(out.indexOf('{'))).siteUrl || null;
	} catch {
		return null;
	}
}

export function viewportFor(aspect) {
	const v = VIEWPORTS[aspect];
	if (!v) throw new Error(`Unknown aspect ${aspect}`);
	return { ...v };
}

// [min, max] seconds for a clip: the clip's own target wins, then the project's range for its type.
export function lengthRange(config, clip = {}) {
	if (Array.isArray(clip.length)) return clip.length;
	return config.length[clip.type || 'standard'] || config.length.standard;
}

// A stable seed per clip, so each clip's cursor starts and moves differently from the others,
// but the same clip repeats exactly (STANDARD, Start and end 2).
export function seedFor(slug) {
	let h = 2166136261;
	for (const ch of String(slug)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
	return (h >>> 0) % 100000;
}
