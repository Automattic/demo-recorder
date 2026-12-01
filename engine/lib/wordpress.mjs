// Talks to a WordPress site through WP-CLI (Studio's `studio wp` by default): PHP files run with
// eval-file, logged-in cookies minted server-side (no password is ever typed), style variations,
// and the reset after an AI take.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PHP = path.join(path.dirname(fileURLToPath(import.meta.url)), 'wordpress');

// The last line of WP-CLI output that parses as JSON, or the trimmed output.
export function lastJson(out) {
	const lines = String(out).trim().split('\n').reverse();
	for (const l of lines) {
		const i = l.indexOf('{');
		const j = l.indexOf('[');
		const k = i < 0 ? j : j < 0 ? i : Math.min(i, j);
		if (k < 0) continue;
		try {
			return JSON.parse(l.slice(k));
		} catch {}
	}
	return String(out).trim();
}

// Names WordPress, Studio or the project template give a site before anyone names it.
const PLACEHOLDER_NAMES = /^(|my wordpress website|my wordpress site|my site|my blog|site title|site name|wordpress)$/i;

// What's missing from a site's identity (STANDARD, Part 2, The demo site 5), from identity.php's
// report: a list of plain sentences, empty when all is well.
export function identityIssues(id) {
	const issues = [];
	const name = String(id.name || '').trim();
	const persona = id.people?.find((p) => p.persona);
	if (PLACEHOLDER_NAMES.test(name)) issues.push(`The site has no name of its own ("${name}").`);
	else if (persona && [persona.login, persona.name, persona.first, `${persona.first} ${persona.last}`].some((n) => n && n.trim().toLowerCase() === name.toLowerCase())) issues.push(`The site name "${name}" is the persona's own name; give the site a name of its own.`);
	if (/^just another wordpress site$/i.test(String(id.tagline || '').trim())) issues.push("The tagline is WordPress's default.");
	if (!id.logo) issues.push('The site has no logo (a photo is fine).');
	if (!id.avatarPlugin) issues.push('The demo-avatars mu-plugin is missing, so people show the default avatar. Run site/build.sh.');
	if (persona && persona.avatar !== 'image') issues.push(`The persona (${persona.name}) has no avatar image.`);
	for (const p of id.people || []) if (p.avatar === 'missing') issues.push(`${p.name}'s demo_avatar points at an attachment that isn't an image.`);
	return issues;
}

export class WordPressSite {
	/** @param {{ path: string, user?: string, cli?: string[], theme?: string, wp?: string }} site @param {string} url */
	constructor(site, url) {
		this.path = site.path;
		this.user = site.user || 'admin';
		this.cli = site.cli || ['studio', 'wp'];
		this.theme = site.theme || null;
		this.wpVersion = site.wp || null;
		this.url = url;
	}

	wp(...args) {
		const [cmd, ...pre] = this.cli;
		return execFileSync(cmd, [...pre, ...args], { cwd: this.path, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();
	}

	// Runs a PHP file with WP loaded (WP-CLI's eval-file; `$args` holds the arguments). The file is
	// copied into the site for the run, because Studio's PHP may only see the site's own folder.
	// Returns the last JSON line it printed, or its output.
	evalFile(file, ...args) {
		const tmp = path.join(this.path, 'wp-content', `.demo-${crypto.randomBytes(4).toString('hex')}.php`);
		fs.copyFileSync(path.resolve(file), tmp);
		try {
			return lastJson(this.wp('eval-file', path.relative(this.path, tmp), ...args.map(String)));
		} finally {
			fs.rmSync(tmp, { force: true });
		}
	}

	evalPhp(php) {
		return lastJson(this.wp('eval', php));
	}

	// Logged-in cookies for the demo user, made with WordPress's own functions.
	authCookies(login = this.user) {
		const j = this.evalPhp(`
			$u = get_user_by('login', ${JSON.stringify(login)});
			if (!$u) { echo wp_json_encode(array('error' => 'no user')); return; }
			$exp = time() + DAY_IN_SECONDS;
			echo wp_json_encode(array(
				'name_auth' => AUTH_COOKIE, 'auth' => wp_generate_auth_cookie($u->ID, $exp, 'auth'),
				'name_li' => LOGGED_IN_COOKIE, 'li' => wp_generate_auth_cookie($u->ID, $exp, 'logged_in'),
			));`);
		if (!j || j.error) throw new Error(`No WordPress user "${login}" on ${this.path}. Set site.user in demo.config.json.`);
		const host = new URL(this.url).hostname;
		return [
			{ name: j.name_auth, value: j.auth, domain: host, path: '/', httpOnly: true },
			{ name: j.name_li, value: j.li, domain: host, path: '/', httpOnly: true },
		];
	}

	// Studio only: is the site running, and if not, start it.
	status() {
		if (this.cli[0] !== 'studio') return null;
		try {
			return lastJson(execFileSync('studio', ['status', '--format', 'json'], { cwd: this.path, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
		} catch {
			return null;
		}
	}

	ensureRunning() {
		const s = this.status();
		if (!s || s.isOnline) return s;
		execFileSync('studio', ['start', '--skip-browser', '--skip-log-details'], { cwd: this.path, stdio: ['ignore', 'pipe', 'pipe'] });
		return this.status();
	}

	// One of the theme's style variations (styles/colors/<name>.json or styles/<name>.json) as the
	// user's global styles, or "none" for the theme's default. Works with the Gutenberg plugin active.
	palette(name = 'none') {
		return this.evalFile(path.join(PHP, 'palette.php'), name, this.user);
	}

	// The site name, tagline, logo, persona and avatars, as identity.php reports them.
	identity() {
		return this.evalFile(path.join(PHP, 'identity.php'), this.user);
	}

	// Everything a demo put in since the baseline goes, and saved originals come back. See reset.php.
	resetToBaseline(opts = {}) {
		this.restoreThemeFiles();
		return this.evalFile(path.join(PHP, 'reset.php'), JSON.stringify({ user: this.user, ...opts }));
	}

	// Records the newest post ID: anything above it counts as made by a take. build.php calls the
	// same thing at the end of every build.
	markBaseline() {
		return this.evalFile(path.join(PHP, 'reset.php'), JSON.stringify({ markBaseline: true }));
	}

	// The theme's files back as they were (an AI take may edit them). From the project's snapshot
	// (site/_pristine/<theme>, made by snapshotTheme) if there is one, else from Studio's own copy of
	// this WordPress version, which has the bundled themes.
	restoreThemeFiles(projectRoot = this.projectRoot) {
		const theme = this.theme;
		if (!theme) return null;
		const dest = path.join(this.path, 'wp-content/themes', theme) + '/';
		const candidates = [];
		if (projectRoot) candidates.push(path.join(projectRoot, 'site/_pristine', theme) + '/');
		if (this.wpVersion) candidates.push(path.join(os.homedir(), '.studio/server-files/wordpress-versions', this.wpVersion, 'wp-content/themes', theme) + '/');
		const src = candidates.find((c) => fs.existsSync(c));
		if (!src) return null;
		execFileSync('rsync', ['-a', '--delete', src, dest]);
		return src;
	}

	snapshotTheme(projectRoot = this.projectRoot) {
		if (!this.theme) throw new Error('Set site.theme in demo.config.json first.');
		const src = path.join(this.path, 'wp-content/themes', this.theme) + '/';
		const dest = path.join(projectRoot, 'site/_pristine', this.theme) + '/';
		fs.mkdirSync(dest, { recursive: true });
		execFileSync('rsync', ['-a', '--delete', src, dest]);
		return dest;
	}
}
