// Run with dev server: ego-browser nodejs < scripts/ego-browser/check-annotation-ui.mjs
// Synthetic camera only. Override globalThis.egoCheckBaseUrl for another port.
const assert = (await import("node:assert/strict")).default;
const task = await taskSpace(`Annotarama annotation QA ${Date.now()}`);
const page = task.page("p1");
const baseUrl = globalThis.egoCheckBaseUrl ?? "http://localhost:3000";
console.log({ spaceId: task.spaceId });
await page.goto(`${baseUrl}/capture`);
await page.cdp("Emulation.setDeviceMetricsOverride", {
	width: 1440,
	height: 900,
	deviceScaleFactor: 1,
	mobile: false,
});
await page.cdp("Emulation.setTouchEmulationEnabled", { enabled: false });
// The SSR button can precede hydration; canvas dimensions are set on mount.
await page.waitForFunction(
	() =>
		document.querySelector('[aria-label="Capture an image"] canvas[width]') ||
		document.querySelector('[aria-label="Photo inspector"]'),
);
await page.evaluate(() => {
	document.querySelector("#react-scan-root")?.remove();
	const canvas = document.createElement("canvas");
	canvas.width = 1080;
	canvas.height = 1920;
	const context = canvas.getContext("2d");
	context.fillStyle = "#cad1d9";
	context.fillRect(0, 0, 1080, 1920);
	context.fillStyle = "#8996a3";
	context.fillRect(100, 180, 880, 1560);
	context.fillStyle = "#dce1e6";
	context.fillRect(120, 200, 840, 1520);
	context.fillStyle = "#354655";
	context.beginPath();
	context.arc(540, 960, 380, 0, Math.PI * 2);
	context.fill();
	context.fillStyle = "#aab4be";
	context.beginPath();
	context.arc(540, 960, 240, 0, Math.PI * 2);
	context.fill();
	context.font = "24px sans-serif";
	context.fillStyle = "#354655";
	context.fillText("DEMO · Inspection image", 40, 60);
	setInterval(() => context.fillRect(0, 0, 1, 1), 50);
	window.cameraQA = {};
	navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(10);
});
const restored = await page.evaluate(() =>
	[...document.querySelectorAll("button")].some(
		(button) => button.textContent === "Retake photo",
	),
);
await page.click(
	restored
		? 'button:has-text("Retake photo")'
		: 'button:has-text("Start camera")',
);
await page.waitForSelector('[aria-label="Capture photo"]');
await page.evaluate(() => {
	const cameraQA = window.cameraQA;
	cameraQA.nativeDraftPut = IDBObjectStore.prototype.put;
	cameraQA.failedDraftWrite = false;
	IDBObjectStore.prototype.put = function (...args) {
		if (
			!cameraQA.failedDraftWrite &&
			this.transaction.db.name === "annotarama-photo-drafts"
		) {
			cameraQA.failedDraftWrite = true;
			throw new DOMException(
				"Storage unavailable fixture",
				"QuotaExceededError",
			);
		}
		return cameraQA.nativeDraftPut.apply(this, args);
	};
});
await page.click('[aria-label="Capture photo"]');
await page.waitForSelector('[aria-label="Review photo"]');
await page.waitForFunction(() =>
	document.body.textContent.includes(
		"This photo could not be saved for this tab.",
	),
);
assert.equal(
	await page.evaluate(() => window.cameraQA.failedDraftWrite),
	true,
	"simulated IndexedDB write failure reaches capture save",
);
await page.evaluate(() => {
	IDBObjectStore.prototype.put = window.cameraQA.nativeDraftPut;
});
await page.click('button:has-text("Retake photo")');
await page.waitForSelector('[aria-label="Capture photo"]');
await page.click('[aria-label="Capture photo"]');
await page.waitForSelector('[aria-label="Review photo"]');
await page.click('button:has-text("Continue to annotate")');
// Also guards against annotation sync running before its annotator is ready.
await page.waitForSelector('[aria-label="Photo inspector"]');
assert.match(await page.snapshot(), /No annotations yet/);
const visibleGestureGuidance = () =>
	page.evaluate(() => {
		const paragraph = document.querySelector('[aria-label="Photo canvas"] p');
		const visible = [...paragraph.children].find(
			(child) => getComputedStyle(child).display !== "none",
		);
		return visible?.textContent.replace(/\s+/g, " ").trim();
	});
assert.equal(
	await visibleGestureGuidance(),
	"Click a box to move or resize · Drag empty space to draw · Scroll to move around a zoomed photo",
);
const photoDetailsButton = 'button:has-text("Photo details")';
const photoDetailsExpanded = () =>
	page.evaluate(
		() =>
			[...document.querySelectorAll('[aria-label="Photo inspector"] button')]
				.find((button) => button.textContent.includes("Photo details"))
				?.getAttribute("aria-expanded") === "true",
	);
const collapsePhotoDetails = async () => {
	if (!(await photoDetailsExpanded())) return;
	await page.click(photoDetailsButton);
	await page.waitForFunction(() => {
		const button = [
			...document.querySelectorAll('[aria-label="Photo inspector"] button'),
		].find((item) => item.textContent.includes("Photo details"));
		const content = document.getElementById(
			button?.getAttribute("aria-controls"),
		);
		return (
			button?.getAttribute("aria-expanded") === "false" &&
			getComputedStyle(content).gridTemplateRows === "0px"
		);
	});
};
await collapsePhotoDetails();
const photoDetails = await page.evaluate(
	() => document.querySelector('[aria-label="Photo inspector"]').textContent,
);
for (const field of [
	"Photo details",
	"Photo quality",
	"1080 × 1920",
	"File size",
	"Sharpness",
	"Lighting",
])
	assert.ok(
		photoDetails.includes(field),
		`missing ${field} in ${photoDetails}`,
	);
assert.doesNotMatch(photoDetails, /Live (focus|lighting|stability)/);
const photoQuality = photoDetails.match(
	/Photo quality\s*·?\s*(Good|Fair|Warning|Poor|Unknown)/,
)?.[1];
assert.ok(photoQuality, `missing overall photo quality in ${photoDetails}`);
const waitForStablePhoto = () =>
	page.waitForFunction(
		() =>
			new Promise((resolve) => {
				requestAnimationFrame(() =>
					requestAnimationFrame(() => {
						const image = document.querySelector('img[alt^="Captured scene"]');
						if (!image) return resolve(false);
						const rect = image.getBoundingClientRect();
						const key = `${Math.round(rect.width)}x${Math.round(rect.height)}`;
						globalThis.egoStable =
							globalThis.egoStableKey === key
								? (globalThis.egoStable ?? 0) + 1
								: 0;
						globalThis.egoStableKey = key;
						resolve(globalThis.egoStable >= 2);
					}),
				);
			}),
	);

const imageBounds = async () =>
	page.evaluate(() => {
		const r = document
			.querySelector('img[alt^="Captured scene"]')
			.getBoundingClientRect();
		return { x: r.x, y: r.y, width: r.width, height: r.height };
	});
const draw = async (index, touch = false) => {
	const box = await imageBounds();
	const x = box.x + box.width * (0.08 + (index % 5) * 0.18);
	const y = box.y + box.height * (0.15 + Math.floor(index / 5) * 0.2);
	if (touch) {
		await page.cdp("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x, y }],
		});
		await page.cdp("Input.dispatchTouchEvent", {
			type: "touchMove",
			touchPoints: [{ x: x + box.width * 0.1, y: y + box.height * 0.12 }],
		});
		await page.cdp("Input.dispatchTouchEvent", {
			type: "touchEnd",
			touchPoints: [],
		});
	} else {
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + box.width * 0.1, y + box.height * 0.12);
		await page.mouse.up();
	}
	await page.waitForSelector('form[aria-label="Edit annotation label"]');
};
const saveLabel = async (label) => {
	await page.fill('textarea[name="label"]', label);
	await page.click('button[aria-label="Save label"]');
	await page.waitForFunction(() => !document.querySelector("textarea"));
};
await draw(0);
await page.fill('textarea[name="label"]', "   ");
await page.click('button[aria-label="Save label"]');
assert.match(await page.snapshot(), /Enter a label before saving/);
await saveLabel("Crack near mounting hole");
await page.click('[aria-label^="Edit label for annotation 1:"]');
await page.waitForSelector("textarea");
assert.equal(
	await page.evaluate(() => document.querySelector("textarea").value),
	"Crack near mounting hole",
);
await page.press('textarea[name="label"]', "Escape");
await page.waitForFunction(() => !document.querySelector("textarea"));
assert.ok(
	await page.evaluate(() =>
		document.activeElement.matches("[data-annotation-id]"),
	),
	"Escape returns focus to annotation row",
);
await page.cdp("Emulation.setDeviceMetricsOverride", {
	width: 390,
	height: 844,
	deviceScaleFactor: 1,
	mobile: true,
});
await page.cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
assert.equal(
	await visibleGestureGuidance(),
	"Drag to draw · Tap a box to edit",
);
assert.equal(
	await page.evaluate(() =>
		Boolean(document.querySelector('[role="slider"]')?.getClientRects().length),
	),
	false,
	"phone inspector has no resizing control",
);
assert.equal(
	await page.evaluate(
		() =>
			!!document.querySelector(
				'button[aria-controls="photo-inspector-content"]',
			),
	),
	false,
	"no duplicate mobile Annotations collapse control",
);
const firstAnnotationBounds = () =>
	page.evaluate(() => {
		const rect = document
			.querySelector(".a9s-annotation .a9s-inner")
			.getBoundingClientRect();
		return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
	});
const touchBefore = await firstAnnotationBounds();
const touchStart = {
	x: touchBefore.x + touchBefore.width / 2,
	y: touchBefore.y + touchBefore.height / 2,
};
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchStart",
	touchPoints: [touchStart],
});
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchMove",
	touchPoints: [{ x: touchStart.x + 35, y: touchStart.y + 35 }],
});
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchEnd",
	touchPoints: [],
});
await page.waitForFunction(() =>
	document
		.querySelector('[aria-label="Annotations"]')
		.textContent.includes("Changes saved for this session."),
);
const touchAfter = await firstAnnotationBounds();
assert.ok(
	touchAfter.x > touchBefore.x + 10 && touchAfter.y > touchBefore.y + 10,
	`touch drag moves existing box: ${JSON.stringify({ touchBefore, touchAfter })}`,
);
assert.equal(
	await page.evaluate(
		() => document.querySelectorAll("[data-annotation-number]").length,
	),
	1,
	"moving by touch does not draw another box",
);
const selectPoint = {
	x: touchAfter.x + touchAfter.width / 2,
	y: touchAfter.y + touchAfter.height / 2,
};
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchStart",
	touchPoints: [selectPoint],
});
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchEnd",
	touchPoints: [],
});
await page.waitForFunction(
	() => document.querySelectorAll(".a9s-handle").length >= 4,
);
const resizeBefore = await firstAnnotationBounds();
const resizeHandle = await page.evaluate(() => {
	const handles = [...document.querySelectorAll(".a9s-handle")].map(
		(handle) => {
			const rect = handle.getBoundingClientRect();
			return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
		},
	);
	return handles.reduce((bottomRight, handle) =>
		handle.x + handle.y > bottomRight.x + bottomRight.y ? handle : bottomRight,
	);
});
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchStart",
	touchPoints: [resizeHandle],
});
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchMove",
	touchPoints: [{ x: resizeHandle.x + 28, y: resizeHandle.y + 24 }],
});
await page.cdp("Input.dispatchTouchEvent", {
	type: "touchEnd",
	touchPoints: [],
});
await page.waitForFunction(() =>
	document
		.querySelector('[aria-label="Annotations"]')
		.textContent.includes("Changes saved for this session."),
);
const resizeAfter = await firstAnnotationBounds();
assert.ok(
	resizeAfter.width > resizeBefore.width + 8 &&
		resizeAfter.height > resizeBefore.height + 8,
	`touch handle drag resizes annotation: ${JSON.stringify({ resizeBefore, resizeAfter })}`,
);
assert.equal(
	await page.evaluate(
		() => document.querySelectorAll("[data-annotation-number]").length,
	),
	1,
	"resizing does not draw another box",
);
console.log("PASS: touch drag moves and resizes existing box");
await page.cdp("Emulation.setDeviceMetricsOverride", {
	width: 1440,
	height: 900,
	deviceScaleFactor: 1,
	mobile: false,
});
await page.cdp("Emulation.setTouchEmulationEnabled", { enabled: false });
for (let index = 1; index < 15; index++) {
	await draw(index);
	await saveLabel(
		index === 1
			? `Long label: ${"Inspect mounting surface before reassembly. ".repeat(12)}`
			: `Inspection area ${index + 1}`,
	);
}
assert.equal(
	await page.evaluate(
		() => document.querySelectorAll("[data-annotation-number]").length,
	),
	15,
);
const annotationNumbers = () =>
	page.evaluate(() =>
		[
			...document.querySelectorAll(
				'[aria-label="Annotations"] ul > li > button[data-annotation-id]',
			),
		].map((button) => button.querySelector("span").textContent.trim()),
	);
await page.click('button:has-text("Oldest")');
assert.deepEqual(
	await annotationNumbers(),
	Array.from({ length: 15 }, (_, index) => String(index + 1)),
);
await page.click('button:has-text("Newest")');
assert.deepEqual(
	await annotationNumbers(),
	Array.from({ length: 15 }, (_, index) => String(15 - index)),
);
const layouts = [];
let markerPosition;
let sawScrollableList = false;
for (const [width, height] of [
	[1440, 900],
	[1024, 768],
	[768, 1024],
	[390, 844],
	[320, 568],
	[844, 390],
	[667, 375],
	[667, 320],
	[720, 450],
]) {
	await page.cdp("Emulation.setDeviceMetricsOverride", {
		width,
		height,
		deviceScaleFactor: 1,
		mobile: width < 1024,
	});
	await page.cdp("Emulation.setTouchEmulationEnabled", {
		enabled: width < 1024,
	});
	await page.evaluate(
		() =>
			new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			),
	);
	if (width < 1024) await collapsePhotoDetails();
	await waitForStablePhoto();
	if (width >= 1024) {
		await page.click('[aria-label="Fit photo to view"]');
		await page.waitForFunction(
			() =>
				document
					.querySelector('[aria-label="Fit photo to view"]')
					.previousElementSibling.textContent.trim() === "100%",
		);
	}
	await page.evaluate(() => {
		document.querySelector(
			'[aria-label="Photo canvas"]',
		).parentElement.scrollTop = 0;
	});
	await page.waitForFunction(() => {
		const image = document.querySelector('img[alt^="Captured scene"]');
		const scroller = image.closest("[style*=aspect-ratio]").parentElement;
		const bounds = image.getBoundingClientRect();
		return (
			bounds.width <= scroller.clientWidth + 1 &&
			bounds.height <= scroller.clientHeight + 1
		);
	});
	const bounds = await page.evaluate(() => {
		const canvas = document
			.querySelector('[aria-label="Photo canvas"]')
			.getBoundingClientRect();
		const inspector = document
			.querySelector('[aria-label="Photo inspector"]')
			.getBoundingClientRect();
		const image = document
			.querySelector('img[alt^="Captured scene"]')
			.getBoundingClientRect();
		const list = document.querySelector('[aria-label="Annotations"] ul');
		const marker = document
			.querySelector('[data-annotation-number="1"]')
			.getBoundingClientRect();
		return {
			overflow: document.documentElement.scrollWidth > innerWidth,
			canvasRight: canvas.right,
			canvasBottom: canvas.bottom,
			inspectorLeft: inspector.left,
			inspectorTop: inspector.top,
			inspectorBottom: inspector.bottom,
			imageLeft: image.left,
			imageRight: image.right,
			imageTop: image.top,
			imageBottom: image.bottom,
			imageWidth: image.width,
			imageHeight: image.height,
			listHeight: list.clientHeight,
			listContentHeight: list.scrollHeight,
			listCanScroll:
				list.scrollHeight > list.clientHeight &&
				["auto", "scroll"].includes(getComputedStyle(list).overflowY),
			markerX: (marker.left + marker.width / 2 - image.left) / image.width,
			markerY: (marker.top + marker.height / 2 - image.top) / image.height,
		};
	});
	const docked = width >= 1024 || (width >= 640 && height <= 544);
	const sectionOrder = await page.evaluate(() => {
		const inspector = document.querySelector('[aria-label="Photo inspector"]');
		const detailsButton = [...inspector.querySelectorAll("button")].find(
			(button) => button.textContent.includes("Photo details"),
		);
		return {
			annotationsTop: inspector
				.querySelector('[aria-label="Annotations"]')
				.getBoundingClientRect().top,
			detailsTop: detailsButton.getBoundingClientRect().top,
			sliderVisible: Boolean(
				inspector.querySelector('[role="slider"]')?.getClientRects().length,
			),
			zoomControlsVisible: Boolean(
				document.querySelector('[aria-label="Zoom in"]')?.getClientRects()
					.length,
			),
		};
	});
	assert.equal(
		sectionOrder.annotationsTop < sectionOrder.detailsTop,
		!docked,
		`mobile order puts annotations before details at ${width}×${height}`,
	);
	assert.equal(
		sectionOrder.sliderVisible,
		false,
		`no redundant inspector slider at ${width}×${height}`,
	);
	assert.equal(
		sectionOrder.zoomControlsVisible,
		true,
		`manual zoom controls remain available at ${width}×${height}`,
	);
	assert.equal(
		bounds.overflow,
		false,
		`no horizontal overflow at ${width}×${height}`,
	);
	assert.ok(
		bounds.listHeight >= 96,
		`annotation list remains usable at ${width}×${height}`,
	);
	sawScrollableList ||= bounds.listCanScroll;
	assert.ok(
		bounds.imageWidth >= 80 && bounds.imageHeight >= 130,
		`canvas remains usable at ${width}×${height}: ${bounds.imageWidth}×${bounds.imageHeight}`,
	);
	assert.ok(
		Math.abs(bounds.imageWidth / bounds.imageHeight - 9 / 16) < 0.01,
		"image aspect ratio unchanged",
	);
	if (width === 1440) {
		const zoomIn = await page.evaluate(() => {
			const image = document.querySelector('img[alt^="Captured scene"]');
			return {
				width: image.getBoundingClientRect().width,
				height: image.getBoundingClientRect().height,
			};
		});
		await page.click('[aria-label="Zoom in"]');
		await page.waitForFunction(
			() =>
				document
					.querySelector('[aria-label="Fit photo to view"]')
					.previousElementSibling.textContent.trim() === "125%",
		);
		const zoomed = await page.evaluate(() => {
			const image = document.querySelector('img[alt^="Captured scene"]');
			const scroller = image.closest("[style*=aspect-ratio]").parentElement;
			const bounds = image.getBoundingClientRect();
			return {
				width: bounds.width,
				height: bounds.height,
				scrollWidth: scroller.scrollWidth,
				scrollHeight: scroller.scrollHeight,
				centerX:
					bounds.left +
					bounds.width / 2 -
					scroller.getBoundingClientRect().left -
					scroller.clientWidth / 2,
				centerY:
					bounds.top +
					bounds.height / 2 -
					scroller.getBoundingClientRect().top -
					scroller.clientHeight / 2,
			};
		});
		assert.ok(
			zoomed.width > zoomIn.width && zoomed.height > zoomIn.height,
			`zoom in enlarges whole photo: ${JSON.stringify({ zoomIn, zoomed })}`,
		);
		assert.ok(
			zoomed.scrollWidth >= zoomed.width &&
				zoomed.scrollHeight >= zoomed.height,
			"zoomed photo remains fully scrollable",
		);
		assert.ok(
			Math.abs(zoomed.centerX) < 6 && Math.abs(zoomed.centerY) < 6,
			`zoomed photo stays centered in canvas: ${JSON.stringify(zoomed)}`,
		);
		if (width === 1440) {
			console.log(
				await page.screenshot({ path: "/tmp/annotation-ui-zoom.png" }),
			);
			await draw(15);
			await saveLabel("Zoomed annotation");
			const marker = await page.evaluate(() => {
				const image = document.querySelector('img[alt^="Captured scene"]');
				const bounds = image.getBoundingClientRect();
				const badge = document
					.querySelector('[data-annotation-number="16"]')
					.getBoundingClientRect();
				return {
					x: (badge.left + badge.width / 2 - bounds.left) / bounds.width,
					y: (badge.top + badge.height / 2 - bounds.top) / bounds.height,
				};
			});
			assert.ok(
				Math.abs(marker.x - 0.08) < 0.03 && Math.abs(marker.y - 0.75) < 0.03,
				`zoom-in drawing matches pointer: ${JSON.stringify(marker)}`,
			);
		}
		await page.click('[aria-label="Zoom out"]');
		await page.waitForFunction(
			() =>
				document
					.querySelector('[aria-label="Fit photo to view"]')
					.previousElementSibling.textContent.trim() === "100%",
		);
		await page.click('[aria-label="Zoom out"]');
		await page.waitForFunction(
			() =>
				document
					.querySelector('[aria-label="Fit photo to view"]')
					.previousElementSibling.textContent.trim() === "75%",
		);
		const zoomedOut = await page.evaluate(() => {
			const image = document.querySelector('img[alt^="Captured scene"]');
			return {
				width: image.getBoundingClientRect().width,
				height: image.getBoundingClientRect().height,
			};
		});
		assert.ok(
			zoomedOut.width < zoomIn.width && zoomedOut.height < zoomIn.height,
			`zoom out reduces photo size: ${JSON.stringify({ zoomIn, zoomedOut })}`,
		);
		if (width === 1440) {
			await draw(16);
			await saveLabel("Zoomed-out annotation");
			const marker = await page.evaluate(() => {
				const image = document.querySelector('img[alt^="Captured scene"]');
				const bounds = image.getBoundingClientRect();
				const badge = document
					.querySelector('[data-annotation-number="17"]')
					.getBoundingClientRect();
				return {
					x: (badge.left + badge.width / 2 - bounds.left) / bounds.width,
					y: (badge.top + badge.height / 2 - bounds.top) / bounds.height,
				};
			});
			assert.ok(
				Math.abs(marker.x - 0.26) < 0.03 && Math.abs(marker.y - 0.75) < 0.03,
				`zoom-out drawing matches pointer: ${JSON.stringify(marker)}`,
			);
		}
		await page.click('[aria-label="Fit photo to view"]');
		await page.waitForFunction(
			() =>
				document
					.querySelector('[aria-label="Fit photo to view"]')
					.previousElementSibling.textContent.trim() === "100%",
		);
		assert.equal(
			await page.evaluate(
				() => document.documentElement.scrollWidth > innerWidth,
			),
			false,
			"zoom does not cause page overflow",
		);
	}
	if (docked) {
		assert.ok(
			bounds.inspectorLeft >= bounds.canvasRight - 1,
			"inspector occupies separate right column",
		);
		assert.ok(
			bounds.imageRight <= bounds.inspectorLeft,
			"inspector never covers photo",
		);
		assert.ok(
			bounds.inspectorBottom <= height + 1,
			"docked inspector fits viewport",
		);
	} else
		assert.ok(
			bounds.inspectorTop >= bounds.canvasBottom - 1,
			"inspector follows photo on phones",
		);
	markerPosition ??= { x: bounds.markerX, y: bounds.markerY };
	const markerDrift = {
		x: Math.abs(bounds.markerX - markerPosition.x) * bounds.imageWidth,
		y: Math.abs(bounds.markerY - markerPosition.y) * bounds.imageHeight,
	};
	assert.ok(
		markerDrift.x < 4 && markerDrift.y < 4,
		`numbered marker stays aligned within 4 screen pixels at ${width}×${height}: ${JSON.stringify(markerDrift)}`,
	);
	await page.click('[aria-label^="Edit label for annotation 17:"]');
	await page.waitForSelector("textarea");
	const popup = await page.evaluate(() => {
		const r = document
			.querySelector('form[aria-label="Edit annotation label"]')
			.getBoundingClientRect();
		return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
	});
	assert.ok(
		popup.x >= 0 &&
			popup.y >= 0 &&
			popup.right <= width + 1 &&
			popup.bottom <= height + 1,
		"label popup fits viewport",
	);
	if (width === 1440 || width === 390)
		console.log(
			await page.screenshot({
				path: `/tmp/annotation-ui-${width === 1440 ? "desktop" : "mobile"}.png`,
			}),
		);
	await page.press('textarea[name="label"]', "Escape");
	await page.waitForFunction(() => !document.querySelector("textarea"));
	layouts.push({ width, height, ...bounds });
}
assert.ok(
	sawScrollableList,
	"long annotation lists scroll when viewport has limited space",
);
// Touch drawing, destructive-action confirmation, and same-tab restore.
await page.cdp("Emulation.setDeviceMetricsOverride", {
	width: 390,
	height: 844,
	deviceScaleFactor: 1,
	mobile: true,
});
await page.evaluate(() => {
	document.querySelector(
		'[aria-label="Photo canvas"]',
	).parentElement.scrollTop = 0;
});
await draw(17, true);
await saveLabel("Touch annotation");
console.log("PASS: touch drawing");
await page.click(
	'[aria-label^="Edit label for annotation 18: Touch annotation"]',
);
await page.waitForSelector("textarea");
await page.click('form button[aria-label^="Delete annotation"]');
await page.waitForSelector('[role="alertdialog"]');
await page.click('[role="alertdialog"] button:has-text("Cancel")');
assert.equal(
	await page.evaluate(
		() => document.querySelectorAll("[data-annotation-id]").length,
	),
	18,
);
await page.click('form button[aria-label^="Delete annotation"]');
await page.waitForSelector('[role="alertdialog"]');
await page.click('[role="alertdialog"] button:has-text("Delete")');
await page.waitForFunction(
	() => document.querySelectorAll("[data-annotation-id]").length === 17,
);
console.log("PASS: confirmed deletion");
await page.waitForFunction(() =>
	document.activeElement.matches("[data-annotation-id]"),
);
console.log("PASS: deletion focus return");
await page.waitForFunction(() =>
	document
		.querySelector('[aria-label="Annotations"]')
		.textContent.includes("Changes saved for this session."),
);
console.log("PASS: saved status before reload");
await page.reload();
await page.waitForFunction(
	() => document.querySelectorAll("[data-annotation-id]").length === 17,
);
assert.ok(
	await page.evaluate(
		() => !!document.querySelector('button[title="Crack near mounting hole"]'),
	),
	"label survives same-tab refresh",
);
await page.click('button:has-text("Photo details")');
const restoredPhotoDetails = await page.evaluate(
	() => document.querySelector('[aria-label="Photo inspector"]').textContent,
);
assert.ok(
	restoredPhotoDetails.includes(photoQuality),
	"saved photo assessment survives same-tab refresh",
);
assert.ok(restoredPhotoDetails.includes("Sharpness"));
assert.ok(restoredPhotoDetails.includes("Lighting"));
const cleanupIds = await page.evaluate(async () => {
	const database = await new Promise((resolve, reject) => {
		const request = indexedDB.open("annotarama-photo-drafts");
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	const activeId = sessionStorage.getItem("annotarama:photo-session");
	const closedTabId = `${activeId}:closed-tab-test`;
	const expiredId = `${activeId}:30-day-expired-test`;
	const transaction = database.transaction("drafts", "readwrite");
	const store = transaction.objectStore("drafts");
	const now = Date.now();
	await new Promise((resolve, reject) => {
		transaction.oncomplete = resolve;
		transaction.onerror = () => reject(transaction.error);
		const request = store.get(activeId);
		request.onsuccess = () => {
			const current = request.result;
			store.put({ ...current, id: closedTabId, updatedAt: now });
			store.put({
				...current,
				id: expiredId,
				updatedAt: now - 31 * 24 * 60 * 60 * 1000,
			});
		};
		request.onerror = () => reject(request.error);
	});
	sessionStorage.setItem("annotarama:photo-session", closedTabId);
	window.dispatchEvent(new Event("pagehide"));
	localStorage.setItem(
		`annotarama:pending-photo-deletion:${closedTabId}`,
		String(now - 6_000),
	);
	sessionStorage.setItem("annotarama:photo-session", activeId);
	window.dispatchEvent(new Event("pageshow"));
	database.close();
	return { activeId, closedTabId, expiredId };
});
await page.waitForFunction(async ({ activeId, closedTabId, expiredId }) => {
	const database = await new Promise((resolve, reject) => {
		const request = indexedDB.open("annotarama-photo-drafts");
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	const transaction = database.transaction("drafts", "readonly");
	const store = transaction.objectStore("drafts");
	const get = (id) =>
		new Promise((resolve, reject) => {
			const request = store.get(id);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
	const [active, closed, expired] = await Promise.all([
		get(activeId),
		get(closedTabId),
		get(expiredId),
	]);
	database.close();
	return Boolean(active) && !closed && !expired;
}, cleanupIds);
assert.equal(
	await page.evaluate(
		(id) => localStorage.getItem(`annotarama:pending-photo-deletion:${id}`),
		cleanupIds.closedTabId,
	),
	null,
	"pagehide cleanup marker clears after grace period",
);
console.log("PASS: pagehide cleanup and 30-day draft expiry");
console.log({ layouts });
console.log(
	"PASS: capture, validation, save/edit, keyboard focus, 17 annotations/long labels, nine layouts, zoom-in/out drawing alignment, centered zoom controls and Fit reset, marker alignment, popup bounds, touch drawing, confirmed deletion, and same-tab restore. Physical-device QA still required.",
);
await task.finish({ keep: [] });
// On failure, isolated browser space stays open for diagnosis.
