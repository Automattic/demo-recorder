#!/usr/bin/env node
// One entry point for a demo project's ./demo launcher:
//   ./demo record <clip> [options]    record a clip (see record.mjs)
//   ./demo rehearse <clip>            run a clip without recording: screenshots around each click
//   ./demo shot <path> [name] [...]   exploration screenshot, accessibility tree, element boxes
//   ./demo doctor [--quiet|--json]    setup checks
//   ./demo site <script> [args]       run a site/ script (.sh, or .php through WP-CLI)
//   ./demo palette <variation|none>   WordPress: switch the theme's style variation
//   ./demo reset-site                 WordPress: back to the baseline (see lib/wordpress/reset.php)
//   ./demo baseline                   WordPress: record the current state as the baseline
//   ./demo snapshot-theme             WordPress: keep a pristine copy of the theme for resets
//   ./demo identity                   WordPress: check the site name, logo and avatars
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ENGINE = path.dirname(fileURLToPath(import.meta.url));
const [cmd, ...rest] = process.argv.slice(2);
const node = (file, a) => process.exit(spawnSync(process.execPath, [path.join(ENGINE, file), ...a], { stdio: 'inherit' }).status ?? 1);

async function wordpress() {
	const { loadProject } = await import('./lib/config.mjs');
	const { WordPressSite } = await import('./lib/wordpress.mjs');
	const { root, config } = loadProject();
	if (config.kind !== 'wordpress') throw new Error('This is not a WordPress project (kind in demo.config.json).');
	const site = new WordPressSite(config.site, config.url);
	site.projectRoot = root;
	site.ensureRunning();
	return { root, site };
}

switch (cmd) {
	case 'record':
		node('record.mjs', rest);
		break;
	case 'rehearse':
		node('record.mjs', [...rest, '--rehearse']);
		break;
	case 'shot':
		node('shot.mjs', rest);
		break;
	case 'doctor':
		node('doctor.mjs', rest);
		break;
	case 'site': {
		const [script, ...a] = rest;
		if (script?.endsWith('.php')) {
			const { root, site } = await wordpress();
			const out = site.evalFile(path.resolve(root, script), ...a);
			console.log(typeof out === 'string' ? out : JSON.stringify(out));
		} else {
			const { loadProject } = await import('./lib/config.mjs');
			const { root } = loadProject();
			process.exit(spawnSync(path.resolve(root, script), a, { cwd: root, stdio: 'inherit' }).status ?? 1);
		}
		break;
	}
	case 'palette': {
		const { site } = await wordpress();
		console.log(JSON.stringify(site.palette(rest[0] || 'none')));
		break;
	}
	case 'reset-site': {
		const { site } = await wordpress();
		console.log(JSON.stringify(site.resetToBaseline()));
		break;
	}
	case 'baseline': {
		const { site } = await wordpress();
		console.log(JSON.stringify(site.markBaseline()));
		break;
	}
	case 'snapshot-theme': {
		const { site } = await wordpress();
		console.log('pristine copy:', site.snapshotTheme());
		break;
	}
	case 'identity': {
		const { site } = await wordpress();
		const { identityIssues } = await import('./lib/wordpress.mjs');
		const id = site.identity();
		const issues = identityIssues(id);
		console.log(`site: "${id.name}" (${id.tagline || 'no tagline'}), logo ${id.logo ? `attachment ${id.logo}` : 'none'}`);
		for (const p of id.people) console.log(`  ${p.persona ? '*' : ' '} ${p.name} (${p.login}): ${p.avatar}`);
		console.log(issues.length ? issues.map((i) => `warn: ${i}`).join('\n') : 'pass: the site has its own name and a logo, and the persona has an avatar');
		process.exit(issues.length ? 1 : 0);
	}
	default:
		console.log(`Usage: ./demo <record|rehearse|shot|doctor|site|palette|reset-site|baseline|snapshot-theme|identity> ...`);
		process.exit(cmd ? 1 : 0);
}
