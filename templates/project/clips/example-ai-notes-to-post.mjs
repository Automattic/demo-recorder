// EXAMPLE (from the State of the Word 2026 set, clip 20): "Turn my notes into a post" with Studio
// Code in the WordPress Studio app, on Lorena's site. Lorena types rough notes and asks for a post
// in her voice; the new post appears first on her home page. The AI result is real; its working
// time is compressed in the encode.
//
// Shows: an AI clip (type 'ai', 30–45 s target), driving the Studio app instead of Chromium, the
// site preview through ctx.studio.Preview, compressFrom()/compressTo() around the wait, and a reset
// that removes whatever the AI made. Needs Studio running with remote debugging (./demo doctor says
// how), the site started, and an AI provider connected in Studio (Settings → Providers).
// Keep region capture (the default): window capture shows a capture icon in place of Studio's traffic lights.
export const clip = {
	slug: 'example-ai-notes-to-post',
	studio: true,
	type: 'ai',
	cleanEnd: false, // it ends resting in the empty chat area, set by run()
};

// Typed at a human pace, the way someone describes what they want (it can be sped up in the edit).
const NOTES = "Turn my notes into a post, in my voice, in Notes: caldo verde, the Saturday version. potatoes, onion, garlic, good olive oil, kale cut thin as hair, a few slices of chouriço. 40 minutes. grandmother's rule: the kale goes in last, two minutes, no more. Use a photo from my library that isn't used anywhere else, and publish it.";

export function reset(ctx) {
	// Templates and pages back to their saved originals, Additional CSS cleared, anything newer than
	// the baseline deleted, and the theme's files restored.
	ctx.site.resetToBaseline();
}

export async function setup(take, ctx) {
	const ui = take.page;
	const host = new URL(ctx.config.url).host;
	const show = ui.getByRole('button', { name: 'Show sidebar' }).first();
	if (await show.isVisible().catch(() => false)) await show.click();
	await ui.getByRole('button', { name: /^New chat for / }).click();
	await ui.waitForTimeout(800);
	const hide = ui.getByRole('button', { name: 'Hide sidebar' }).first();
	if (await hide.isVisible().catch(() => false)) await hide.click();
	const showChat = ui.getByRole('button', { name: 'Show chat' });
	if (await showChat.isVisible().catch(() => false)) await showChat.click();
	await ui.waitForTimeout(400);
	// The home page from the top: the hero and the first row of posts.
	take.preview = await ctx.studio.Preview.open(host);
	await take.preview.goto(ctx.config.url + '/');
	await take.preview.eval(`document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = 'eager'))`);
	await take.preview.eval('Promise.all([...document.images].map((i) => i.decode().catch(() => {})))');
	await take.preview.eval(`window.scrollTo({ top: 0, behavior: 'instant' })`);
	await ui.waitForTimeout(1200);
	// Start in the empty chat area.
	await take.cursorAt(200, 600);
}

export async function run(take, ctx) {
	const ui = take.page;
	const pv = take.preview;

	await take.click(ui.getByPlaceholder(/^Work with /));
	await take.pause(700);
	await take.type(NOTES, { cps: 16 });
	await take.pause(900);

	// Send, and let Studio Code work. The wait plays back as about 6 s.
	const worked = ui.getByText(/^Worked for /);
	const before = await worked.count();
	await take.click(ui.getByRole('button', { name: 'Send message' }));
	take.compressFrom();
	for (let i = 0; i < 600 && (await worked.count()) <= before; i++) await take.wait(500);
	await take.wait(1500); // let the reply and its screenshots render
	take.compressTo(6);
	await take.pause(1200);

	// Reload the preview: the new post leads the grid. Open it.
	await take.click(ui.getByRole('button', { name: 'Reload' }));
	await take.wait(1800);
	await pv.eval('Promise.all([...document.images].map((i) => i.decode().catch(() => {})))');
	await take.pause(1300);
	const off = await ctx.studio.previewOffset(ui);
	const first = await pv.box('.wp-block-post-template .wp-block-post-featured-image');
	await take.click([off.x + first.x + first.width * 0.55, off.y + first.y + first.height * 0.45]);
	await take.wait(1800);
	await pv.eval('Promise.all([...document.images].map((i) => i.decode().catch(() => {})))').catch(() => {});
	await take.pause(700);
	// Scroll to the title and the text, as a reader would.
	await pv.eval(`(() => { const h = document.querySelector('h1, .wp-block-post-title'); window.scrollTo({ top: scrollY + h.getBoundingClientRect().top - 90, behavior: 'smooth' }); })()`);
	await take.wait(1400);
	// Rest off the preview, so nothing in the post shows a hover state.
	await take.moveTo([200, 640]);
	pv.close();
	await take.pause(900);
}
