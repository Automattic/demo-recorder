#!/usr/bin/env node
// Records a clip: reset → setup → cursor start → still start → the clip's steps → clean end →
// still end, up to `takes` times until a take has no dropped frames; then encodes it, runs the
// built-in checks and writes the review files.
//
// Run from inside a demo project (a folder with demo.config.json):
//   node <engine>/record.mjs <clip> [options]      (or ./demo record <clip>)
//
//   --takes N          tries before giving up on a clean take (default: config.takes, 2)
//   --rehearse         run the clip without recording: screenshots around every click, no video
//   --fresh            a new random cursor start instead of reusing the last take's
//   --seed N           a specific seed (implies --fresh)
//   --from-take FILE   reuse the seed and cursor start from that take's .take.json
//   --aspect 4:3       override the clip's or project's aspect ratio
//   --capture MODE     region, window or headless (overrides the clip and project)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { loadProject, viewportFor, lengthRange, seedFor } from './lib/config.mjs';
import { Take } from './lib/take.mjs';
import { encodeTake, outputTime, probe, contactSheet, grab } from './lib/encode.mjs';
import { runChecks, frameGaps, failed, formatChecks, foreignUi } from './lib/checks.mjs';
import { WordPressSite, lastJson, identityIssues } from './lib/wordpress.mjs';
import { writeNotesDraft } from './lib/notes.mjs';
import { screenProblems } from './lib/screencap.mjs';
import * as studioApp from './lib/studio.mjs';

const ENGINE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (k) => args.includes(k);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const VALUED = ['--takes', '--seed', '--from-take', '--aspect', '--capture'];
const name = args.find((a, i) => !a.startsWith('--') && !VALUED.includes(args[i - 1]));
if (!name) {
	console.error('Usage: record.mjs <clip> [--rehearse] [--takes N] [--fresh] [--seed N] [--from-take FILE] [--aspect 4:3] [--capture region|window|headless]');
	process.exit(1);
}

const { root, config } = loadProject();

// Keep the Mac awake for the whole run: no display sleep (which also keeps the screen saver and its
// lock away) and no idle sleep. A screen-capture take would record the screen saver or stop
// getting frames; any take stops if the Mac sleeps. caffeinate lets go by itself when this process
// ends, and touches nothing else (a mouse jiggler moves the real pointer, which can hover the page).
// It can't stop a closed lid.
if (process.platform === 'darwin') spawn('caffeinate', ['-dims', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {}).unref();
const clipFile = [name, path.join(root, 'clips', name), path.join(root, 'clips', `${name}.mjs`)].map((p) => path.resolve(root, p)).find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
if (!clipFile) throw new Error(`No clip "${name}" in ${path.join(root, 'clips')}`);
const mod = await import(pathToFileURL(clipFile).href);
const clip = { slug: path.basename(clipFile, '.mjs'), type: 'standard', cleanEnd: true, ...(mod.clip || {}) };
const { slug } = clip;

// Rules as code, before anything runs: what the clip's source does that the engine now owns or
// the standard asks otherwise.
const src = fs.readFileSync(clipFile, 'utf8');
const lint = [];
if (/\.fill\(/.test(src)) lint.push('uses .fill(): text appears at once. Use take.type() for typing, take.setValue() for values.');
if (/stage(Start|End)\(/.test(src)) lint.push('calls stageStart()/stageEnd(): record.mjs runs the still start and end now; remove them.');
if (/cleanEnd\(/.test(src) && clip.cleanEnd !== false) lint.push('calls cleanEnd() itself: record.mjs runs it after run(); set clip.cleanEnd (options or false) instead.');
for (const l of lint) console.warn(`  clip: ${l}`);

const site = config.kind === 'wordpress' ? new WordPressSite(config.site, config.url) : null;
if (site) {
	site.projectRoot = root;
	site.ensureRunning();
}

// Helpers a clip gets as `ctx`.
const ctx = {
	root,
	config,
	site,
	clip,
	vars: {},
	// The WordPress Studio app driver (AI demos): Preview (its site preview), previewOffset.
	studio: studioApp,
	// Run a project script (site/notes-draft.sh, say) from the project folder; returns its last JSON line.
	sh(script, ...a) {
		return lastJson(execFileSync(path.resolve(root, script), a.map(String), { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
	},
	// Run a project PHP file on the WordPress site (WP-CLI eval-file); returns its last JSON line.
	evalFile(file, ...a) {
		if (!site) throw new Error('evalFile needs a WordPress project (kind: "wordpress").');
		return site.evalFile(path.resolve(root, file), ...a);
	},
	url(p = '') {
		const filled = String(p).replace(/\{(\w+)\}/g, (_, k) => {
			if (!(k in ctx.vars)) throw new Error(`clip.start uses {${k}}, but reset() didn't set ctx.vars.${k}`);
			return ctx.vars[k];
		});
		return /^https?:|^file:/.test(filled) ? filled : config.url + (filled.startsWith('/') ? '' : '/') + filled;
	},
};

const rehearse = flag('--rehearse');
const outBase = path.join(root, 'out', clip.work ? '_work' : '');
const outDir = path.join(outBase, slug);
const outFile = path.join(outDir, `${slug}.mp4`);
const summaryFile = path.join(outDir, `${slug}.take.json`);

// Seed and cursor start: reuse the last take's, so a re-record keeps its timing and path.
let seed = seedFor(slug);
let start = null;
const from = opt('--from-take') ? path.resolve(opt('--from-take')) : !flag('--fresh') && !opt('--seed') && fs.existsSync(summaryFile) ? summaryFile : null;
if (from) {
	const prev = JSON.parse(fs.readFileSync(from, 'utf8'));
	seed = prev.seed ?? seed;
	start = prev.cursorStart?.point || null;
	console.log(`reusing seed ${seed} and cursor start ${JSON.stringify(start)} from ${path.relative(root, from)} (--fresh for new ones)`);
}
if (opt('--seed')) seed = +opt('--seed');

const aspect = opt('--aspect') || clip.aspect || config.aspect;
const viewport = viewportFor(aspect);
let capture = opt('--capture') || clip.capture || config.capture;
// Screen capture needs the Screen Recording permission, room on the main display and the compiled
// helper. When it can't run here, the take records headless instead and says so, unless screen
// capture was asked for by name (--capture, or headlessFallback: false) or the clip records the
// Studio app, which only screen capture can do: then it stops, with the fixes.
let fallback = null;
if (capture !== 'headless') {
	const problems = await screenProblems(viewport);
	if (problems.length) {
		const list = problems.map((p) => `  - ${p.detail}.${p.fix ? `\n    Fix: ${p.fix}` : ''}`).join('\n');
		const stop = clip.studio ? 'This clip records the WordPress Studio app, which needs screen capture' : opt('--capture') || config.headlessFallback === false ? `Screen capture (${capture}) was asked for` : null;
		if (stop) {
			console.error(`${stop}, and it can't run here:\n${list}${clip.studio ? '' : '\nOr record headless: --capture headless.'}`);
			process.exit(3);
		}
		fallback = { from: capture, problems };
		console.warn(`Screen capture can't run here, so this take records headless:\n${list}`);
		capture = 'headless';
	}
}
const maxTakes = rehearse ? 1 : +opt('--takes', config.takes);
const takesDir = path.join(root, '.takes', slug);
const rehearseDir = path.join(outDir, 'rehearsal');

let best = null;
for (let n = 1; n <= maxTakes; n++) {
	const dir = path.join(takesDir, `take-${n}`);
	if (rehearse) {
		fs.rmSync(rehearseDir, { recursive: true, force: true });
		fs.mkdirSync(rehearseDir, { recursive: true });
	}
	const take = new Take({ seed, viewport, capture, site, start, studioPort: config.studioApp.debugPort, rehearse: rehearse ? rehearseDir : null });
	let meta;
	try {
		await mod.reset?.(ctx);
		if (clip.studio) await take.attachStudio();
		else await take.open(ctx.url(typeof clip.start === 'function' ? clip.start(ctx) : clip.start || '/'));
		await mod.setup?.(take, ctx);
		await take.placeStart();
		await take.startCapture(dir);
		if (rehearse) await take.page.screenshot({ path: path.join(rehearseDir, 'start.png') });
		// What the page alone looks like right now, to spot anything else in the captured frames.
		else if (!clip.studio && capture !== 'headless') {
			take.pageShotAt = Date.now() / 1000;
			await take.page.screenshot({ path: path.join(dir, 'page-start.png') }).catch(() => (take.pageShotAt = null));
		}
		await take.stageStart();
		await mod.run(take, ctx);
		if (clip.cleanEnd !== false) await take.cleanEnd(clip.cleanEnd === true ? {} : clip.cleanEnd);
		await take.stageEnd();
		meta = await take.stopCapture();
		meta.pageShotAt = take.pageShotAt || null;
		if (rehearse) await take.page.screenshot({ path: path.join(rehearseDir, 'end.png') });
	} finally {
		await take.close();
		await mod.cleanup?.(ctx);
	}
	if (rehearse) {
		best = { n, dir, meta };
		break;
	}
	const gaps = frameGaps(meta);
	const bad = meta.dropped + gaps.length;
	console.log(`take ${n}: ${meta.frames.length} frames captured, ${meta.dropped} dropped, ${gaps.length} gap(s) while the page moved`);
	if (!best || bad < best.bad) {
		if (best) fs.rmSync(best.dir, { recursive: true, force: true });
		best = { n, dir, meta, bad };
	} else {
		fs.rmSync(dir, { recursive: true, force: true });
	}
	if (bad === 0) break;
}

const { meta } = best;
const at = (ts) => +outputTime(meta, ts).toFixed(2);

if (rehearse) {
	const summary = {
		clip: slug,
		rehearsal: true,
		seconds: +(meta.end - meta.start).toFixed(2),
		cursorStart: meta.cursorStart,
		markers: meta.markers.map(([t, l]) => [+(t - meta.start).toFixed(2), l]),
		warnings: meta.warnings.map(([t, c, m]) => [+(t - meta.start).toFixed(2), c, m]),
		linkRests: meta.rests.filter(([, k]) => k === 'link').map(([t, , el]) => [+(t - meta.start).toFixed(2), el]),
		end: meta.endState,
		capture,
		fallback,
		lint,
	};
	fs.writeFileSync(path.join(rehearseDir, 'rehearsal.json'), JSON.stringify(summary, null, 1));
	fs.rmSync(takesDir, { recursive: true, force: true });
	console.log(`rehearsal: ${summary.seconds} s, ${meta.markers.filter(([, l]) => l === 'click').length} clicks, screenshots in ${path.relative(root, rehearseDir)}/`);
	for (const [, , m] of summary.warnings) console.log(`  rule: ${m}`);
	process.exit(0);
}

// Keep versions (STANDARD, Process 4): our earlier output moves to out/_work/<slug>/vN/. Only the
// files the recorder made; the person's own edit projects and exports in out/<slug>/ stay put.
if (fs.existsSync(outFile)) {
	const workDir = path.join(root, 'out', '_work', slug);
	fs.mkdirSync(workDir, { recursive: true });
	let v = 1;
	while (fs.existsSync(path.join(workDir, `v${v}`))) v++;
	const dest = path.join(workDir, `v${v}`);
	fs.mkdirSync(dest);
	for (const f of [outFile, summaryFile, path.join(outDir, 'review')]) if (fs.existsSync(f)) fs.renameSync(f, path.join(dest, path.basename(f)));
	console.log(`previous version moved to ${path.relative(root, dest)}/`);
}

await encodeTake(meta, best.dir, outFile);
const info = probe(outFile);
const length = lengthRange(config, clip);
const checks = runChecks(meta, info, { length, file: outFile });
// Headless frames are the page alone, so nothing else can be in them.
if (meta.pageShotAt && capture !== 'headless') {
	const first = meta.frames[0].ts;
	const regions = foreignUi(path.join(best.dir, meta.file), meta.pageShotAt - first + 0.1, path.join(best.dir, 'page-start.png'), meta.viewport);
	if (regions) checks.splice(1, 0, { id: 'foreign-ui', rule: 'Content 4: nothing on screen but the page (no browser bars, bubbles or notifications)', status: regions.length ? 'fail' : 'pass', detail: regions.length ? `the recording differs from the page at the ${regions.join(', ')}: look at frames/start.png` : 'the first frame matches the page', retry: false });
}
if (site) {
	// The site's identity is checked on every recording: it's easy to forget, and it shows in the editor.
	let issues;
	try {
		issues = identityIssues(site.identity());
	} catch (e) {
		issues = [`Couldn't read the site's identity: ${e.message.split('\n')[0]}`];
	}
	checks.push({ id: 'site-identity', rule: 'The demo site 5: site name, logo and avatars', status: issues.length ? 'warn' : 'pass', detail: issues.join(' ') || 'the site has its own name and a logo, and the persona has an avatar', retry: false });
}
if (fallback) {
	checks.unshift({ id: 'capture-fallback', rule: 'Capture: recorded headless, not from the screen', status: 'warn', retry: false,
		detail: `screen capture couldn't run (${fallback.problems.map((p) => p.detail).join('; ')}). Only the page is in the picture: system menus, file pickers and file drags show as drawn stand-ins; browser chrome and other apps can't appear. The fixes are in the .take.json under "fallback".` });
}
if (lint.length) checks.push({ id: 'clip-source', rule: 'Clip source', status: 'warn', detail: lint.join(' '), retry: false });

// Review files (STANDARD, Review): a contact sheet, full-size frames before and after each click,
// the take's data, and a NOTES draft with the built-in checks filled in.
const reviewDir = path.join(outDir, 'review');
fs.mkdirSync(path.join(reviewDir, 'frames'), { recursive: true });
contactSheet(outFile, path.join(reviewDir, 'contact.jpg'));
const grabs = [['start', 0.3]];
meta.markers.filter(([, l]) => l === 'click').forEach(([ts], i) => {
	grabs.push([`click${String(i + 1).padStart(2, '0')}-before`, at(ts) - 0.25], [`click${String(i + 1).padStart(2, '0')}-after`, at(ts) + 0.9]);
});
grabs.push(['end', info.duration - 0.1]);
for (const [label, t] of grabs) grab(outFile, Math.min(t, info.duration - 0.05), path.join(reviewDir, 'frames', `${label}.png`));

const summary = {
	clip: slug,
	file: path.basename(outFile),
	take: best.n,
	seed: meta.seed,
	cursorStart: meta.cursorStart,
	aspect,
	capture,
	fallback,
	output: info,
	length,
	steps: meta.markers.filter(([, l]) => !['start', 'end'].includes(l)).map(([ts, l]) => [at(ts), l]),
	compressed: meta.compress.map(([s, e, target]) => [at(s), +(e - s).toFixed(1), target]),
	checks,
	recordedAt: new Date().toISOString(),
};
fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 1));
fs.writeFileSync(path.join(reviewDir, 'take-raw.json'), JSON.stringify(meta));
writeNotesDraft({ file: path.join(reviewDir, 'NOTES.draft.md'), root, config, clip, summary, standard: path.join(ENGINE, '..', 'skills/record-demo/STANDARD.md') });
fs.rmSync(takesDir, { recursive: true, force: true });

console.log(`\nwrote ${path.relative(root, outFile)}: ${info.duration} s, ${info.size}, ${info.fps} fps, ${(fs.statSync(outFile).size / 1e6).toFixed(1)} MB`);
console.log(`checks:\n${formatChecks(checks)}`);
console.log(`review: ${path.relative(root, reviewDir)}/ (contact.jpg, frames/, NOTES.draft.md)`);
if (fallback) {
	console.log(`\nRecorded headless, because screen capture can't run here. To record from the screen:`);
	for (const p of fallback.problems) console.log(`  - ${p.detail}.${p.fix ? `\n    ${p.fix}` : ''}`);
}
process.exit(failed(checks).length ? 2 : 0);
