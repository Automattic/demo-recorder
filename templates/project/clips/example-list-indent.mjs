// EXAMPLE (from the State of the Word 2026 set, clip 17): multi-select list indent in WordPress 7.2,
// on Lorena's site in Ipsum's Golden Hour palette. Lorena tidies a flat ingredients list into two
// groups: select a run of items, press Tab, and they nest under the item above.
//
// Shows: a reset() that puts the exact state in place through a site script, a palette switched for
// the clip and back afterwards, framing the canvas in setup(), keycaps for a shortcut that is the
// point of the step. It runs as is only on a site built like Lorena's; read it as a pattern.
export const clip = {
	slug: 'example-list-indent',
	start: '/wp-admin/post.php?post={post}&action=edit',
	type: 'standard',
	// The indented items stay selected at the end, which shows what moved: no breadcrumb click.
	cleanEnd: { exit: 'always' },
};

export function reset(ctx) {
	// The top toolbar here: the floating one would cover the list items being selected.
	ctx.vars.post = ctx.evalFile('site/examples/recipe-list.php', 'top-toolbar').post;
	ctx.site.palette('05-golden-hour');
}

export function cleanup(ctx) {
	ctx.site.palette('none');
}

export async function setup(take) {
	const { page } = take;
	const canvas = page.frameLocator('iframe[name="editor-canvas"]');
	await canvas.locator('li', { hasText: 'floury potatoes' }).waitFor();
	await take.imagesReady(page.frames().find((f) => f.name() === 'editor-canvas'));
	// Frame the canvas on the title and the list (the featured image sits above). Fonts and the
	// duotone image settle late; frame() keeps at it until the title holds still.
	await take.frame(canvas.locator('h1, .wp-block-post-title').first(), { top: 40 });
	await page.waitForTimeout(800);
}

// Where an item's own text starts or ends, in page coordinates: the first click goes just before
// the first character and the shift-click just after the last, so both end items are selected in
// full (mid-word clicks left them half selected).
async function textEdge(page, text, edge) {
	const frameBox = await page.locator('iframe[name="editor-canvas"]').boundingBox();
	const frame = page.frames().find((f) => f.name() === 'editor-canvas');
	const r = await frame.evaluate(([t, e]) => {
		const li = [...document.querySelectorAll('li')].find((l) => l.firstChild?.textContent?.includes(t) || l.textContent.trim().startsWith(t));
		const range = document.createRange();
		const node = [...li.childNodes].find((n) => n.nodeType === 3 || n.nodeName === 'SPAN') || li.firstChild;
		range.selectNodeContents(node);
		const rects = range.getClientRects();
		const rect = e === 'start' ? rects[0] : rects[rects.length - 1];
		return { x: e === 'start' ? rect.left + 1 : rect.right + 2, y: rect.top + rect.height / 2 };
	}, [text, edge]);
	return [frameBox.x + r.x, frameBox.y + r.y];
}

async function selectRun(take, first, last) {
	await take.click(await textEdge(take.page, first, 'start'));
	await take.pause(450);
	take.keyShow('shift');
	await take.page.keyboard.down('Shift');
	await take.click(await textEdge(take.page, last, 'end'));
	await take.page.keyboard.up('Shift');
	await take.wait(120);
	take.keyHide('shift');
	await take.pause(650);
}

export async function run(take) {
	// The soup: potatoes to garlic, Tab.
	await selectRun(take, '4 floury potatoes', '2 cloves of garlic');
	await take.tapKey('Tab', 'tab');
	await take.pause(800);

	// To finish: kale to olive oil, Tab.
	await selectRun(take, 'A bunch of kale', 'Good olive oil');
	await take.tapKey('Tab', 'tab');
	await take.pause(1200);
}
