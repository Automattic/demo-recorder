#!/usr/bin/env node
// Swap a re-recorded take into a copy of an edited Screen Studio project, so a re-record doesn't
// cost the edit (STANDARD, Part 3, 4).
//
//   node swap.mjs <project.screenstudio> <new.mp4> [--old-take FILE] [--open] [--no-reveal] [--json]
//
// 1. Copies the project to "<name> (take N).screenstudio" next to it (an APFS clone: instant, no
//    extra space until it changes). The original is never written to.
// 2. Replaces the one MP4 in the copy's recording/ folder. No MP4, or more than one: it stops.
// 3. Warns when a zoom or trim ends after the new video does, and when the size or frame rate
//    differs.
// 4. With the recorder's metadata for both takes, lists how far each step moved, and which zooms
//    to check. The old take's metadata is found by matching the project's video against
//    out/<clip>/<clip>.take.json and out/_work/<clip>/v*/; --old-take names it instead.
// 5. Leaves Screen Studio's own files (metadata.json, cache/, QuickLook/) alone, then reveals the
//    copy in Finder (or opens it with --open).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ffprobeBin } from '../../engine/lib/ff.mjs';

const SHIFT_NOTICE = 0.15; // seconds; smaller step shifts don't matter to a zoom

export function probeVideo(file) {
	const j = JSON.parse(execFileSync(ffprobeBin(), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,nb_frames:format=duration', '-of', 'json', file], { encoding: 'utf8' }));
	const s = j.streams[0];
	const [n, d] = s.r_frame_rate.split('/').map(Number);
	return { width: s.width, height: s.height, fps: +(n / d).toFixed(3), frames: +s.nb_frames, duration: +(+j.format.duration).toFixed(3) };
}

export function findMp4s(bundle) {
	const rec = path.join(bundle, 'recording');
	if (!fs.existsSync(rec)) return [];
	return fs.readdirSync(rec).filter((f) => f.toLowerCase().endsWith('.mp4')).map((f) => path.join(rec, f));
}

export function nextCopyName(bundle) {
	const dir = path.dirname(bundle);
	const base = path.basename(bundle, '.screenstudio').replace(/ \(take \d+\)$/, '');
	for (let n = 2; ; n++) {
		const p = path.join(dir, `${base} (take ${n}).screenstudio`);
		if (!fs.existsSync(p)) return p;
	}
}

// Zooms and trims (slices) with their source times, in seconds.
export function editRanges(bundle) {
	const j = JSON.parse(fs.readFileSync(path.join(bundle, 'project.json'), 'utf8'));
	const scenes = j.json?.scenes || j.scenes || [];
	const out = [];
	for (const sc of scenes) {
		(sc.zooms || []).forEach((z, i) => out.push({ kind: 'zoom', n: i + 1, start: z.sourceStartMs / 1000, end: z.sourceEndMs / 1000, disabled: !!z.isDisabled }));
		(sc.slices || []).forEach((z, i) => out.push({ kind: 'trim', n: i + 1, start: z.sourceStartMs / 1000, end: z.sourceEndMs / 1000 }));
	}
	return out;
}

// The recorder's summary (<clip>.take.json) that belongs to a video: by its name, else by a frame
// count match among the clip's earlier versions.
export function takeFor(video, { clipDir = null, frames = null } = {}) {
	const own = video.replace(/\.mp4$/i, '.take.json');
	if (!frames && fs.existsSync(own)) return own;
	if (!clipDir) return null;
	const slug = path.basename(clipDir);
	const work = path.join(clipDir, '..', '_work', slug);
	const candidates = [path.join(clipDir, `${slug}.take.json`)];
	if (fs.existsSync(work)) for (const v of fs.readdirSync(work)) candidates.push(path.join(work, v, `${slug}.take.json`));
	for (const c of candidates.filter((f) => fs.existsSync(f))) {
		const t = JSON.parse(fs.readFileSync(c, 'utf8'));
		if (frames && t.output?.frames === frames) return c;
	}
	return null;
}

// How far each step moved between two takes, paired in order while their labels match.
export function stepShifts(oldTake, newTake) {
	const a = oldTake.steps || [];
	const b = newTake.steps || [];
	const out = [];
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		if (a[i][1] !== b[i][1]) break;
		out.push({ n: i + 1, label: a[i][1], old: a[i][0], new: b[i][0], shift: +(b[i][0] - a[i][0]).toFixed(2) });
	}
	return { pairs: out, matched: out.length === a.length && a.length === b.length };
}

export function swap(bundle, newMp4, { oldTake = null } = {}) {
	bundle = path.resolve(bundle.replace(/\/$/, ''));
	newMp4 = path.resolve(newMp4);
	if (!bundle.endsWith('.screenstudio') || !fs.statSync(bundle).isDirectory()) throw new Error(`Not a Screen Studio project: ${bundle}`);
	if (!fs.existsSync(newMp4)) throw new Error(`No such video: ${newMp4}`);
	const mp4s = findMp4s(bundle);
	if (mp4s.length !== 1) throw new Error(`Expected exactly one MP4 in ${path.join(bundle, 'recording')}, found ${mp4s.length}. Nothing changed.`);
	const oldVideo = probeVideo(mp4s[0]);
	const newVideo = probeVideo(newMp4);

	const warnings = [];
	for (const r of editRanges(bundle)) {
		if (r.end > newVideo.duration + 0.01) warnings.push(`${r.kind} ${r.n} ends at ${r.end.toFixed(2)} s, after the new take ends (${newVideo.duration.toFixed(2)} s).`);
	}
	if (oldVideo.width !== newVideo.width || oldVideo.height !== newVideo.height) warnings.push(`The size changed: ${oldVideo.width} x ${oldVideo.height} → ${newVideo.width} x ${newVideo.height}.`);
	if (Math.abs(oldVideo.fps - newVideo.fps) > 0.01) warnings.push(`The frame rate changed: ${oldVideo.fps} → ${newVideo.fps} fps.`);

	// Step shifts, when the recorder's metadata exists for both takes.
	let shifts = null;
	const newTakeFile = takeFor(newMp4);
	const oldTakeFile = oldTake || takeFor(newMp4, { clipDir: path.dirname(newMp4), frames: oldVideo.frames });
	if (newTakeFile && oldTakeFile && path.resolve(newTakeFile) !== path.resolve(oldTakeFile)) {
		const o = JSON.parse(fs.readFileSync(oldTakeFile, 'utf8'));
		const n = JSON.parse(fs.readFileSync(newTakeFile, 'utf8'));
		shifts = { ...stepShifts(o, n), oldTake: oldTakeFile, newTake: newTakeFile };
		const zooms = editRanges(bundle).filter((r) => r.kind === 'zoom' && !r.disabled);
		shifts.zooms = zooms.map((z) => {
			const near = shifts.pairs.filter((p) => p.old >= z.start - 0.5 && p.old <= z.end + 0.5);
			const worst = near.reduce((m, p) => (Math.abs(p.shift) > Math.abs(m) ? p.shift : m), 0);
			return { n: z.n, start: +z.start.toFixed(2), end: +z.end.toFixed(2), shift: worst, check: Math.abs(worst) >= SHIFT_NOTICE };
		});
	}

	// The copy: an APFS clone, so it's instant. The original is only ever read.
	const copy = nextCopyName(bundle);
	execFileSync('cp', ['-c', '-R', bundle, copy]);
	const target = path.join(copy, 'recording', path.basename(mp4s[0]));
	fs.rmSync(target);
	execFileSync('cp', ['-c', newMp4, target]);
	return { original: bundle, copy, replaced: path.relative(copy, target), oldVideo, newVideo, warnings, shifts };
}

function report(r) {
	const lines = [`Copied to: ${r.copy}`, `Replaced ${r.replaced} (${r.oldVideo.duration.toFixed(2)} s → ${r.newVideo.duration.toFixed(2)} s). The original is unchanged.`];
	if (r.warnings.length) lines.push('', 'Check:', ...r.warnings.map((w) => `  - ${w}`));
	if (r.shifts) {
		lines.push('', `Step times (old → new)${r.shifts.matched ? '' : ', as far as the steps match'}:`);
		for (const p of r.shifts.pairs) lines.push(`  ${String(p.n).padStart(2)}. ${p.label.padEnd(10)} ${p.old.toFixed(2)} → ${p.new.toFixed(2)} s (${p.shift >= 0 ? '+' : ''}${p.shift.toFixed(2)})${Math.abs(p.shift) >= SHIFT_NOTICE ? '  ← moved' : ''}`);
		const nudge = r.shifts.zooms.filter((z) => z.check);
		lines.push('', nudge.length ? `Zooms to nudge: ${nudge.map((z) => `zoom ${z.n} (${z.start}–${z.end} s, steps moved up to ${z.shift > 0 ? '+' : ''}${z.shift} s)`).join('; ')}.` : 'No zoom covers a step that moved noticeably; the zooms should still fit.');
	} else {
		lines.push('', 'No recorder metadata for one of the takes, so step shifts are unknown: check each zoom.');
	}
	return lines.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const args = process.argv.slice(2);
	const pos = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--old-take');
	if (pos.length !== 2) {
		console.error('Usage: swap.mjs <project.screenstudio> <new.mp4> [--old-take FILE] [--open] [--no-reveal] [--json]');
		process.exit(1);
	}
	try {
		const r = swap(pos[0], pos[1], { oldTake: args.includes('--old-take') ? args[args.indexOf('--old-take') + 1] : null });
		console.log(args.includes('--json') ? JSON.stringify(r, null, 1) : report(r));
		if (args.includes('--open')) execFileSync('open', [r.copy]);
		else if (!args.includes('--no-reveal')) execFileSync('open', ['-R', r.copy]);
	} catch (e) {
		console.error(e.message);
		process.exit(1);
	}
}
