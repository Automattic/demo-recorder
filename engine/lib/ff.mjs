// Where ffmpeg and ffprobe come from: DEMO_FFMPEG / DEMO_FFPROBE if set, then a system install
// that has libx264 (Homebrew, say), then the copies bundled through npm (ffmpeg-static and
// @ffprobe-installer/ffprobe), so nobody has to install anything system-wide.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function works(bin, args) {
	try {
		return execFileSync(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 });
	} catch {
		return null;
	}
}

function which(name) {
	return works('/usr/bin/which', [name])?.trim() || null;
}

function bundled(pkg, key) {
	try {
		const p = key ? require(pkg)[key] : require(pkg);
		if (!p || !fs.existsSync(p)) return null;
		// npm may skip the packages' install scripts, which is where they'd make the binary executable.
		try {
			fs.accessSync(p, fs.constants.X_OK);
		} catch {
			fs.chmodSync(p, 0o755);
		}
		return p;
	} catch {
		return null;
	}
}

let cache = null;

export function tools() {
	if (cache) return cache;
	const candidates = (envVar, name, pkg, key) => [process.env[envVar], which(name), bundled(pkg, key)].filter(Boolean);
	let ffmpeg = null;
	for (const c of candidates('DEMO_FFMPEG', 'ffmpeg', 'ffmpeg-static')) {
		const enc = works(c, ['-hide_banner', '-encoders']);
		if (enc && enc.includes('libx264')) {
			ffmpeg = c;
			break;
		}
	}
	let ffprobe = null;
	for (const c of candidates('DEMO_FFPROBE', 'ffprobe', '@ffprobe-installer/ffprobe', 'path')) {
		if (works(c, ['-version'])) {
			ffprobe = c;
			break;
		}
	}
	cache = { ffmpeg, ffprobe };
	return cache;
}

export function ffmpegBin() {
	const { ffmpeg } = tools();
	if (!ffmpeg) throw new Error('No ffmpeg with libx264 found. Run /demo-setup.');
	return ffmpeg;
}

export function ffprobeBin() {
	const { ffprobe } = tools();
	if (!ffprobe) throw new Error('No ffprobe found. Run /demo-setup.');
	return ffprobe;
}
