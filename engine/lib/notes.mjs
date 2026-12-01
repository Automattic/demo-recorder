// A NOTES.md draft for a recorded clip: the facts and the built-in checks filled in, and every
// other rule of the standard listed for Claude to mark pass or waived (STANDARD, Review 4).
import fs from 'node:fs';
import path from 'node:path';

// The rules of STANDARD.md as [part, section, number, short text, builtIn].
export function parseStandard(text) {
	const rules = [];
	let part = '';
	let section = '';
	for (const line of text.split('\n')) {
		const p = line.match(/^## (Part \d+)/);
		if (p) part = p[1];
		const s = line.match(/^### (.+)/);
		if (s) section = s[1].trim();
		const r = line.match(/^(\d+)\. (.+)/);
		if (r && part && section) {
			const body = r[2];
			const bold = body.match(/^\*\*(.+?)\*\*/);
			let short = bold ? bold[1] : body.split(/(?<=\.)\s/)[0];
			short = short.replace(/\*\*/g, '').replace(/\s*\(built in[^)]*\)\.?/, '').replace(/\.$/, '');
			if (short.length > 90) short = short.slice(0, 87).replace(/\s+\S*$/, '') + '…';
			rules.push({ part, section, n: +r[1], short, builtIn: /\(built in/.test(body) });
		}
	}
	return rules;
}

export function writeNotesDraft({ file, root, config, clip, summary, standard }) {
	const rules = fs.existsSync(standard) ? parseStandard(fs.readFileSync(standard, 'utf8')) : [];
	const parts = config.kind === 'wordpress' ? ['Part 1', 'Part 2'] : ['Part 1'];
	// The AI rules and the Studio app know-how only apply to AI clips.
	const ai = clip.type === 'ai' || !!clip.studio;
	const o = summary.output;
	const statusWord = { pass: 'Pass', fail: '**Fail**', warn: 'Warn', note: 'Note' };
	const lines = [
		`# ${clip.slug}: review notes`,
		'',
		'> Draft written by the recorder. Claude checks the contact sheet and frames, fills in every `?`, and saves this as NOTES.md.',
		'',
		`- **Clip:** \`out/${clip.work ? '_work/' : ''}${clip.slug}/${summary.file}\`. ${o.duration} s, ${o.size}, ${o.codec} ${o.pixFmt}, ${o.fps} fps, ${o.audioStreams ? 'with audio' : 'no audio'}, ${o.bitrateMbps} Mbps.`,
		`- **Story:** ?`,
		`- **Re-record:** \`./demo record ${clip.slug}\` (reuses seed ${summary.seed} and the cursor start ${JSON.stringify(summary.cursorStart?.point)}; \`--fresh\` for new ones).`,
		`- **Take:** ${summary.take}. Steps at ${summary.steps.map(([t, l]) => `${t} s (${l})`).join(', ') || 'none'}.`,
		...(summary.compressed.length ? [`- **Compressed:** ${summary.compressed.map(([t, real, target]) => `${real} s of waiting at ${t} s shown as about ${target} s`).join('; ')}.`] : []),
		'',
		'## Built-in checks',
		'',
		'| Check | Result | Detail |',
		'| --- | --- | --- |',
		...summary.checks.map((c) => `| ${c.rule} | ${statusWord[c.status]} | ${String(c.detail).replace(/\|/g, '\\|')} |`),
		'',
		'## The standard',
		'',
		'Mark each line Pass, or Waived with the reason. Built-in lines can point to the checks above.',
		'',
		'| Rule | Result | Notes |',
		'| --- | --- | --- |',
		...rules.filter((r) => parts.includes(r.part) && (ai || !/^(AI demos|WordPress Studio and Studio Code)$/.test(r.section))).map((r) => `| ${r.section} ${r.n}: ${r.short} | ${r.builtIn ? 'Built in' : '?'} |  |`),
		'',
		'## Flaws to name when showing the clip',
		'',
		'- ?',
		'',
	];
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, lines.join('\n'));
}
