// EXAMPLE (from the State of the Word 2026 set, clip 10): the Icon block in WordPress 7.2, on
// Lorena's site. Her "Elsewhere" page has a default icon on its first line; she replaces it from
// the new icon library, then colours all three icons with the palette's Accent.
//
// Shows: the block toolbar next to the block, typing a search at a human pace, park() so the real
// mouse doesn't leave a hover outline behind, a retry when a click didn't take, and the breadcrumb
// clean end. It runs as is only on a site built like Lorena's; read it as a pattern.
export const clip = {
	slug: 'example-icon-block',
	start: '/wp-admin/post.php?post={page}&action=edit',
	type: 'standard',
	// One quiet click on the root breadcrumb deselects the last icon, then the cursor leaves.
	cleanEnd: { breadcrumb: true },
};

// Where the real mouse waits when the drawn cursor's spot would leave a hover state behind: the
// empty stretch of the editor's top bar, right of the document title.
const REST = [1250, 64];

export function reset(ctx) {
	ctx.vars.page = ctx.evalFile('site/examples/icons-page.php').page;
}

export async function setup(take) {
	const { page } = take;
	const canvas = page.frameLocator('iframe[name="editor-canvas"]');
	await canvas.locator('p', { hasText: 'Porto' }).waitFor();
	await take.imagesReady(page.frames().find((f) => f.name() === 'editor-canvas'));
	await page.waitForTimeout(1500);
}

export async function run(take) {
	const { page } = take;
	const canvas = page.frameLocator('iframe[name="editor-canvas"]');

	// Replace the Porto line's default icon from the icon library.
	await take.click(canvas.locator('.wp-block-icon').first(), { jitter: 0.05 });
	await take.pause(600);
	await take.click(page.getByRole('button', { name: 'Replace', exact: true }));
	await take.pause(1100);
	const dialog = page.getByRole('dialog');
	await take.click(dialog.getByPlaceholder('Search'));
	await take.type('map', { cps: 8 });
	await take.pause(800);
	await take.click(dialog.getByRole('option', { name: 'Map Marker' }).or(dialog.getByRole('button', { name: 'Map Marker' })).first());
	await take.park(...REST);
	await take.pause(1000);

	// Colour: each icon takes the palette's Accent, through Styles → Color. Top to bottom (bottom to
	// top fails: a selected icon's toolbar floats over the line above, and the next click hits it).
	const icons = canvas.locator('.wp-block-icon');
	for (let i = 0; i < 3; i++) {
		// The first icon is still selected from the library: straight to its colour.
		if (i > 0) {
			await take.click(icons.nth(i), { jitter: 0.05 });
			await take.pause(300);
		}
		const styles = page.getByRole('tab', { name: 'Styles' });
		// Make sure the Icon block took the click (once, right after the library closed, it didn't).
		for (let t = 0; t < 3 && !(await styles.isVisible().catch(() => false)); t++) {
			await take.wait(500);
			if (!(await styles.isVisible().catch(() => false))) await take.click(icons.nth(i), { jitter: 0.02 });
		}
		if ((await styles.getAttribute('aria-selected')) !== 'true') {
			await take.click(styles);
			await take.pause(350);
		}
		await take.click(page.locator('.block-editor-block-inspector').getByRole('button', { name: 'Color', exact: true }).first());
		await take.pause(400);
		const popover = page.locator('.components-popover');
		await take.click(popover.getByRole('option', { name: 'Accent', exact: true }).or(popover.getByRole('button', { name: 'Accent', exact: true })).first(), { jitter: 0.05 });
		// The real mouse leaves the popover's spot, or the footer underneath shows a hover outline.
		await take.park(...REST);
		await take.pause(350);
		await page.keyboard.press('Escape');
		await take.pause(200);
	}
}
