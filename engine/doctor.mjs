#!/usr/bin/env node
// Setup checks for /demo-setup, and the silent check at the start of every demo.
//
//   node doctor.mjs              every check, as a readable list
//   node doctor.mjs --json       the same as JSON (for Claude)
//   node doctor.mjs --quiet      one line if all is well; otherwise only what needs doing
//   node doctor.mjs --fix <id>   do a user-space step: deps, chromium, capture
//   node doctor.mjs --project    also (re)write the ./demo launcher in the current demo project
//   --wordpress / --web          which checks apply (default: from demo.config.json, else both)
//
// Nothing here needs a password or a system dialog. Steps that do (command line tools, Screen
// Recording permission, installing Studio) are reported with exact instructions for the person.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProjectRoot, loadProject, VIEWPORTS } from './lib/config.mjs';
import { mainDisplay, displayFits, testCapture, DISPLAY_FIX, permissionFix, hostApp } from './lib/screencap.mjs';


const ENGINE = path.dirname(fileURLToPath(import.meta.url));
const SCK_SRC = path.join(ENGINE, 'tools/sck-record.swift');
const SCK_BIN = path.join(ENGINE, 'bin/sck-record');
const args = process.argv.slice(2);
const flag = (k) => args.includes(k);

const run = (cmd, a = [], o = {}) => {
	const r = spawnSync(cmd, a, { encoding: 'utf8', timeout: o.timeout ?? 20000, cwd: o.cwd, env: o.env });
	return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
};
const which = (name) => {
	const r = run('/bin/zsh', ['-lc', `command -v ${name}`]);
	return r.ok ? r.out.split('\n').pop() : null;
};
const exists = (p) => fs.existsSync(p);

// ---- fixes (user space) ----------------------------------------------------------------

function fixDeps() {
	console.log('Installing the engine’s packages (Playwright, ffmpeg, ffprobe) into', path.join(ENGINE, 'node_modules'));
	execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: ENGINE, stdio: 'inherit' });
	// npm may skip install scripts; ffmpeg-static downloads its binary in one.
	const ffs = path.join(ENGINE, 'node_modules/ffmpeg-static');
	if (exists(ffs) && !exists(path.join(ffs, 'ffmpeg'))) execFileSync(process.execPath, ['install.js'], { cwd: ffs, stdio: 'inherit' });
}

function fixChromium() {
	execFileSync(process.execPath, [path.join(ENGINE, 'node_modules/playwright/cli.js'), 'install', 'chromium'], { cwd: ENGINE, stdio: 'inherit' });
}

function fixCapture() {
	fs.mkdirSync(path.dirname(SCK_BIN), { recursive: true });
	execFileSync('swiftc', ['-O', '-swift-version', '5', SCK_SRC, '-o', SCK_BIN], { stdio: ['ignore', 'inherit', 'pipe'] });
	console.log('Compiled', SCK_BIN);
}

const FIXES = { deps: fixDeps, chromium: fixChromium, capture: fixCapture };
if (flag('--fix')) {
	const id = args[args.indexOf('--fix') + 1];
	if (!FIXES[id]) {
		console.error(`--fix takes one of: ${Object.keys(FIXES).join(', ')}`);
		process.exit(1);
	}
	FIXES[id]();
	process.exit(0);
}

// ---- checks ------------------------------------------------------------------------------

const projectRoot = findProjectRoot();
let kind = flag('--wordpress') ? 'wordpress' : flag('--web') ? 'web' : null;
let project = null;
if (projectRoot) {
	try {
		project = loadProject(projectRoot);
		kind ??= project.config.kind;
	} catch (e) {
		project = { error: e.message };
	}
}
const wordpress = kind !== 'web'; // unknown: include the WordPress checks

const checks = [];
// status: ok | missing | warn | ask | skip. who: 'claude' (a user-space step, with the person's OK)
// or 'person' (needs a system dialog, a password, a purchase or a choice).
const add = (id, need, status, detail, fix = null, who = null, required = true) => checks.push({ id, need, status, detail, fix, who, required });

// macOS 14 or later.
const macos = run('sw_vers', ['-productVersion']).out;
const major = +macos.split('.')[0];
if (process.platform !== 'darwin') add('macos', 'macOS 14 or later', 'missing', `This is ${process.platform}. The recorder uses macOS ScreenCaptureKit, so it only runs on a Mac.`, null, 'person');
else add('macos', 'macOS 14 or later', major >= 14 ? 'ok' : 'missing', `macOS ${macos} on ${os.arch()}`, major >= 14 ? null : 'Update macOS (System Settings → General → Software Update).', 'person');
const stopHere = process.platform !== 'darwin' || major < 14;

if (!stopHere) {
	// Command line tools (swiftc).
	const clt = run('xcode-select', ['-p']);
	const swiftc = which('swiftc');
	// Screen capture is optional: without it the recorder records headless (web pages only). These
	// checks say what screen capture needs, but never block "ready".
	const SCREEN = ' Only for screen capture: without it, the recorder records headless (web pages only).';
	add('clt', 'Xcode command line tools (screen capture)', clt.ok && swiftc ? 'ok' : 'missing', clt.ok ? `${clt.out}` : 'not installed',
		'Run `xcode-select --install` (with the person’s OK). A system dialog opens; the person clicks Install and waits for it to finish.' + SCREEN, 'person', false);

	// Node 20+.
	const nodeMajor = +process.versions.node.split('.')[0];
	add('node', 'Node 20 or later', nodeMajor >= 20 ? 'ok' : 'missing', `Node ${process.versions.node}`,
		'Install Node 20 or later: the LTS installer from https://nodejs.org, or `brew install node`.', 'person');

	// Engine packages.
	const deps = ['playwright', 'ffmpeg-static', '@ffprobe-installer/ffprobe'].filter((p) => !exists(path.join(ENGINE, 'node_modules', p)));
	add('deps', 'Engine packages (Playwright, ffmpeg, ffprobe)', deps.length ? 'missing' : 'ok', deps.length ? `missing: ${deps.join(', ')}` : 'installed', '`node doctor.mjs --fix deps` (npm install in the plugin’s engine folder; about 100 MB).', 'claude');

	if (!deps.length) {
		// Playwright's Chromium.
		let chromiumPath = null;
		try {
			const { chromium } = await import('playwright');
			chromiumPath = chromium.executablePath();
		} catch {}
		add('chromium', 'Playwright Chromium', chromiumPath && exists(chromiumPath) ? 'ok' : 'missing', chromiumPath && exists(chromiumPath) ? chromiumPath.replace(os.homedir(), '~') : 'not downloaded',
			'`node doctor.mjs --fix chromium` (downloads Chromium for testing into ~/Library/Caches/ms-playwright; about 200 MB).', 'claude');

		// ffmpeg and ffprobe.
		const { tools } = await import('./lib/ff.mjs');
		const t = tools();
		const where = (p) => (!p ? 'none' : p.includes('node_modules') ? 'bundled' : p);
		add('ffmpeg', 'ffmpeg and ffprobe', t.ffmpeg && t.ffprobe ? 'ok' : 'missing', `ffmpeg: ${where(t.ffmpeg)}, ffprobe: ${where(t.ffprobe)}`,
			'`node doctor.mjs --fix deps` again (the bundled ffmpeg downloads in an install step). If that fails: `brew install ffmpeg`, with the person’s OK.', 'claude');
	}

	// The capture helper.
	const built = exists(SCK_BIN) && fs.statSync(SCK_BIN).mtimeMs >= fs.statSync(SCK_SRC).mtimeMs;
	add('capture', 'Screen capture helper', built ? 'ok' : 'missing', built ? 'compiled' : 'not compiled yet', '`node doctor.mjs --fix capture` (compiles tools/sck-record.swift with swiftc; a few seconds; needs the command line tools).' + SCREEN, 'claude', false);

	if (built) {
		// Display: 2x, and room for the window on the main display (the one with the menu bar).
		const d = mainDisplay();
		if (d) {
			const ok169 = displayFits(d, VIEWPORTS['16:9']);
			const ok43 = displayFits(d, VIEWPORTS['4:3']);
			add('display', 'A Retina main display with room for the recording window (screen capture)', ok169 ? 'ok' : ok43 ? 'warn' : 'missing',
				`main display ${d.width} x ${d.height} points at ${d.scale}x` + (ok169 ? '' : ok43 ? ': room for 4:3 clips only' : ': too small for screen capture'),
				DISPLAY_FIX + SCREEN, 'person', false);
		}

		// Screen Recording permission: a 1-second test capture.
		const perm = await testCapture();
		const host = hostApp();
		add('permission', 'Screen Recording permission (screen capture)', perm.ok ? 'ok' : 'missing', perm.ok ? `a test capture worked (granted to ${host})` : `the test capture failed${perm.err ? `: ${perm.err.split('\n')[0]}` : ''}`,
			permissionFix(host) + SCREEN, 'person', false);
	}

	if (wordpress) {
		const studioApp = ['/Applications/Studio.app', path.join(os.homedir(), 'Applications/Studio.app')].find(exists);
		add('studio', 'WordPress Studio', studioApp ? 'ok' : 'missing', studioApp || 'not installed',
			'The person downloads and installs Studio from https://developer.wordpress.com/studio/ and opens it once.', 'person', false);
		const studioCli = which('studio') || [path.join(os.homedir(), '.local/bin/studio')].find(exists);
		const onPath = !!which('studio');
		add('studio-cli', 'Studio CLI', studioCli ? (onPath ? 'ok' : 'warn') : 'missing', studioCli ? `${studioCli.replace(os.homedir(), '~')}${onPath ? '' : ' (not on PATH)'}` : 'not found',
			studioCli && !onPath ? 'Add ~/.local/bin to PATH: `echo \'export PATH="$HOME/.local/bin:$PATH"\' >> ~/.zshrc`, then open a new terminal.' : 'In Studio: Settings → General → WordPress Studio CLI (on by default; it links `studio` into ~/.local/bin). Or, standalone: `npm install -g wp-studio`.', studioCli && !onPath ? 'claude' : 'person', false);
		if (flag('--mcp')) {
			const mcp = run('claude', ['mcp', 'list'], { timeout: 45000 });
			const has = /wordpress-studio|studio mcp/.test(mcp.out);
			add('studio-mcp', 'Studio MCP server (optional)', mcp.ok ? (has ? 'ok' : 'missing') : 'skip', mcp.ok ? (has ? 'configured' : 'not configured') : 'could not run `claude mcp list`',
				'With the person’s OK: `claude mcp add wordpress-studio -- studio mcp` (Studio’s Settings → Agents shows the same). It applies to new sessions.', 'claude', false);
		}
		add('studio-ai', 'Studio Code AI provider (AI demos only)', 'ask', 'only Studio can tell', 'For AI demos, the person connects an AI provider in Studio: Settings → Providers.', 'person', false);
	}

	add('figma', 'Figma connector (optional)', 'ask', 'Claude checks for Figma tools in this session', 'With a Figma file, demo content (copy, images, colours) can come from it. The person authorises the Figma connector in Claude’s settings.', 'person', false);
	const screenStudio = ['/Applications/Screen Studio.app', path.join(os.homedir(), 'Applications/Screen Studio.app')].find(exists);
	add('editor', 'A video editor (optional)', screenStudio ? 'ok' : 'ask', screenStudio ? 'Screen Studio (the swap helper works with it)' : 'any editor that imports MP4 works', null, 'person', false);
}

// The project's ./demo launcher points at this engine.
if (projectRoot && flag('--project')) {
	const launcher = path.join(projectRoot, 'demo');
	const body = `#!/bin/zsh\n# Runs the demo-recorder engine. Rewritten by /demo-setup when the plugin moves or updates.\nexec node ${JSON.stringify(path.join(ENGINE, 'cli.mjs'))} "$@"\n`;
	if (!exists(launcher) || fs.readFileSync(launcher, 'utf8') !== body) {
		fs.writeFileSync(launcher, body, { mode: 0o755 });
		add('launcher', 'The project’s ./demo launcher', 'ok', 'written', null, null, false);
	}
}
if (project?.error) add('project', 'demo.config.json', 'missing', project.error, 'Fix demo.config.json.', 'claude');

// ---- report -------------------------------------------------------------------------------

const todo = checks.filter((c) => c.status === 'missing' && c.required);
const optional = checks.filter((c) => (c.status === 'missing' || c.status === 'warn') && !c.required);
// Screen capture is ready only when its four checks are; otherwise recordings fall back to headless.
const SCREEN_IDS = ['clt', 'capture', 'display', 'permission'];
const screenTodo = checks.filter((c) => SCREEN_IDS.includes(c.id) && c.status === 'missing');
const screenReady = !screenTodo.length && SCREEN_IDS.every((id) => checks.some((c) => c.id === id));
if (flag('--json')) {
	console.log(JSON.stringify({ engine: ENGINE, project: projectRoot, kind: kind || 'both', ready: !todo.length, screenCapture: screenReady, checks }, null, 1));
} else if (flag('--quiet')) {
	if (!todo.length) console.log(`demo-recorder: ready${screenReady ? '' : ' (headless only: screen capture needs ' + screenTodo.map((c) => c.need.replace(/ \(screen capture\)/, '')).join('; ') + ')'}${optional.filter((c) => !SCREEN_IDS.includes(c.id)).length ? ` (optional: ${optional.filter((c) => !SCREEN_IDS.includes(c.id)).map((c) => c.need).join('; ')})` : ''}`);
	else for (const c of todo) console.log(`needs: ${c.need}: ${c.detail}. Fix: ${c.fix}`);
} else {
	const mark = { ok: '✓', missing: '✗', warn: '!', ask: '?', skip: '-' };
	for (const c of checks) console.log(`${mark[c.status]} ${c.need}: ${c.detail}${c.status !== 'ok' && c.fix ? `\n    → ${c.fix}` : ''}`);
	console.log(todo.length ? `\n${todo.length} required item(s) to do.` : screenReady ? '\nReady to record.' : `\nReady to record headless (web pages only, with stand-ins for system menus and file pickers). Screen capture also needs: ${screenTodo.map((c) => c.need.replace(/ \(screen capture\)/, '')).join('; ')}.`);
}
process.exit(todo.length ? 1 : 0);
