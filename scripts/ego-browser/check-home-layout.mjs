// Run with the dev server: ego-browser nodejs < scripts/ego-browser/check-home-layout.mjs
const assert = (await import("node:assert/strict")).default;
const task = await taskSpace(`Annotarama home layout ${Date.now()}`);
const page = task.page("p1");
const baseUrl = globalThis.egoCheckBaseUrl ?? "http://localhost:3000";
await page.goto(baseUrl);
await page.waitForSelector("#hero-title", { state: "visible" });
await page.waitForSelector('[role="img"][aria-label^="An illustrative"]', {
	state: "visible",
});

const layouts = [];
for (const [width, height] of [
	[320, 568],
	[390, 844],
	[844, 390],
	[768, 1024],
	[1024, 768],
	[1440, 900],
]) {
	await page.cdp("Emulation.setDeviceMetricsOverride", {
		width,
		height,
		deviceScaleFactor: 1,
		mobile: width < 1280,
	});
	const layout = await page.evaluate(() => {
		const title = document.querySelector("#hero-title");
		const titleBounds = title.getBoundingClientRect();
		const hero = title.parentElement.getBoundingClientRect();
		const illustration = document
			.querySelector('[role="img"][aria-label^="An illustrative"]')
			.getBoundingClientRect();
		const action = document
			.querySelector('a[href="/capture"]')
			.getBoundingClientRect();
		return {
			width: innerWidth,
			height: innerHeight,
			documentWidth: document.documentElement.scrollWidth,
			titleWidth: titleBounds.width,
			actionVisible: action.width > 0 && action.height > 0,
			actionFitsWidth: action.left >= 0 && action.right <= innerWidth + 1,
			illustrationWidth: illustration.width,
			illustrationFitsWidth:
				illustration.left >= 0 && illustration.right <= innerWidth + 1,
			heroRight: hero.right,
			illustrationLeft: illustration.left,
			heroBottom: hero.bottom,
			illustrationTop: illustration.top,
		};
	});
	assert.equal(
		layout.documentWidth,
		width,
		`no horizontal overflow at ${width}×${height}`,
	);
	assert.ok(layout.titleWidth > 0, `hero title visible at ${width}×${height}`);
	assert.ok(
		layout.actionVisible && layout.actionFitsWidth,
		`capture action fits at ${width}×${height}`,
	);
	assert.ok(
		layout.illustrationWidth > 0 && layout.illustrationFitsWidth,
		`illustration fits at ${width}×${height}`,
	);
	if (width >= 1024) {
		assert.ok(
			layout.illustrationLeft >= layout.heroRight - 1,
			`hero and illustration sit side by side at ${width}×${height}`,
		);
	} else {
		assert.ok(
			layout.illustrationTop >= layout.heroBottom - 1,
			`hero and illustration stack at ${width}×${height}`,
		);
	}
	layouts.push(layout);
}

await page.cdp("Emulation.setDeviceMetricsOverride", {
	width: 390,
	height: 844,
	deviceScaleFactor: 1,
	mobile: true,
});
await page.click('a[href="/capture"]');
await page.waitForURL(`${baseUrl}/capture`);
console.log({ layouts, mobileCaptureNavigation: await page.url() });
await task.finish({ keep: [] });
// On failure, isolated browser space stays open for diagnosis.
