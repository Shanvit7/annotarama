import { expect, test } from "@playwright/test";
import { installSyntheticCamera } from "./camera-fixture";

test("front and rear quality settle when Android media time is stationary", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(HTMLVideoElement.prototype, "currentTime", {
			configurable: true,
			get: () => 0,
			set: () => {},
		});
	});
	await installSyntheticCamera(page);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await expect(
		page.getByRole("button", { name: "Switch camera" }),
	).toBeVisible();
	await expect(
		page.getByText("Looks good — take the photo now."),
	).toBeVisible();
	await page.getByRole("button", { name: "Switch camera" }).click();
	await expect(
		page.getByText("Looks good — take the photo now."),
	).toBeVisible();

	const cameraState = await page.evaluate(() => window.cameraFixtureState);
	expect(cameraState?.activeCamera).toBe("front-camera");
	expect(cameraState?.previewConstraintRequests).toBe(0);
	expect(cameraState?.previewRequest).toEqual({
		width: 3840,
		height: 2160,
		resizeMode: "none",
	});
});

test("mobile scan avoids UI-thread pixel readback under CPU throttling", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await installSyntheticCamera(page);
	await page.addInitScript(() => {
		CanvasRenderingContext2D.prototype.getImageData = () => {
			throw new Error("Live scan must read pixels in its worker");
		};
	});
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
	const workers: string[] = [];
	page.on("worker", (worker) => workers.push(worker.url()));
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await expect(
		page.getByText("Looks good — take the photo now."),
	).toBeVisible();
	await expect(page.getByLabel("Live camera preview")).toHaveCSS(
		"object-fit",
		"contain",
	);
	expect(workers.some((url) => url.includes("photo-quality.worker"))).toBe(
		true,
	);
	await page.getByRole("button", { name: "Stop camera" }).click();
	await expect(
		page.getByRole("button", { name: "Start camera" }),
	).toBeVisible();
	await cdp.detach();
});

test("stalled frame transfer falls back instead of keeping quality in loading", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await installSyntheticCamera(page);
	await page.addInitScript(() => {
		window.createImageBitmap = () => {
			document.documentElement.dataset.frameTransferStarted = "true";
			return new Promise(() => {});
		};
	});
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await expect(page.locator("html")).toHaveAttribute(
		"data-frame-transfer-started",
		"true",
	);
	await page.evaluate(() =>
		window.dispatchEvent(new Event("orientationchange")),
	);
	await expect(
		page.getByText("Looks good — take the photo now."),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Capture photo" }),
	).toBeEnabled();
});

test("stalled frame callbacks do not strand mobile scan or capture", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await installSyntheticCamera(page);
	await page.addInitScript(() => {
		HTMLVideoElement.prototype.requestVideoFrameCallback = () => 1;
		HTMLVideoElement.prototype.cancelVideoFrameCallback = () => {};
		Object.defineProperty(navigator, "vendor", {
			configurable: true,
			value: "Apple Computer, Inc.",
		});
	});
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await expect(
		page.getByText("Looks good — take the photo now."),
	).toBeVisible();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Continue to annotate" }),
	).toBeEnabled();
});

test("live quality stops promising a good shot when the preview is soft", async ({
	page,
}) => {
	await installSyntheticCamera(page, false, false, false, false, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await expect(page.getByText("Adjust capture conditions")).toBeVisible();
	await expect(page.getByText("Good capture conditions")).toHaveCount(0);
});

test("iOS capture uses the live frame instead of the still-photo pipeline", async ({
	page,
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "userAgent", {
			configurable: true,
			value:
				"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
		});
	});
	await installSyntheticCamera(page, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() => window.cameraFixtureState?.nativePhotoSettings),
		)
		.toBeNull();
	const photo = page.getByAltText("Captured scene");
	await expect(photo).toHaveJSProperty("complete", true);
	const pixel = await photo.evaluate((image: HTMLImageElement) => {
		const canvas = document.createElement("canvas");
		canvas.width = 1;
		canvas.height = 1;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Could not inspect captured photo");
		context.drawImage(image, 320, 240, 1, 1, 0, 0, 1, 1);
		return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
	});
	expect(pixel.some((channel) => channel > 20)).toBe(true);
});

test("denied camera permission explains how to recover and retrying works", async ({
	page,
}) => {
	await installSyntheticCamera(page, false, false, false, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await expect(page.getByRole("alert").first()).toHaveText(
		/Allow camera access in your browser settings/,
	);
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(
		page.getByRole("button", { name: "Capture photo" }),
	).toBeVisible();
});

test("an interrupted camera discards an in-flight native capture", async ({
	page,
}) => {
	await installSyntheticCamera(page, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.evaluate(() => {
		if (window.cameraFixtureState) {
			window.cameraFixtureState.holdNativePhoto = true;
		}
	});
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect
		.poll(() =>
			page.evaluate(() => window.cameraFixtureState?.nativeCaptureStarted),
		)
		.toBe(true);
	await page.evaluate(() => {
		const video = document.querySelector("video");
		const stream = video?.srcObject;
		if (!(stream instanceof MediaStream)) throw new Error("Camera not running");
		stream.getVideoTracks()[0]?.dispatchEvent(new Event("ended"));
	});
	await expect(page.getByRole("alert").first()).toHaveText(
		"The camera was interrupted. Start it again to continue.",
	);
	await page.evaluate(() => window.cameraFixtureState?.releaseNativePhoto?.());
	await expect(page.getByAltText("Captured scene")).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("Safari capture avoids its native still-photo blob", async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperties(navigator, {
			userAgent: {
				configurable: true,
				value:
					"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
			},
			vendor: { configurable: true, value: "Apple Computer, Inc." },
		});
	});
	await installSyntheticCamera(page, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() => window.cameraFixtureState?.nativePhotoSettings),
		)
		.toBeNull();
});

test("rejected maximum still settings fall back to the camera default, not a cropped ratio", async ({
	page,
}) => {
	await installSyntheticCamera(page, true, false, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() => window.cameraFixtureState?.nativePhotoSettings),
		)
		.toBeNull();
});

test("native camera JPEG is stored without a full-resolution re-encode", async ({
	page,
}) => {
	await installSyntheticCamera(page, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	const workerUrls: string[] = [];
	page.on("worker", (worker) => workerUrls.push(worker.url()));
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	await expect
		.poll(() => workerUrls.some((url) => url.includes("photo-quality.worker")))
		.toBe(true);
	const nativePhotoIsUnchanged = await page.evaluate(async () => {
		const state = window.cameraFixtureState;
		const id = sessionStorage.getItem("annotarama:photo-session");
		if (!state?.nativeBlob || !id) return false;
		const database = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open("annotarama-photo-drafts");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const draft = await new Promise<{
			blob: Blob;
			width: number;
			height: number;
		}>((resolve, reject) => {
			const request = database
				.transaction("drafts")
				.objectStore("drafts")
				.get(id);
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const original = new Uint8Array(await state.nativeBlob.arrayBuffer());
		const stored = new Uint8Array(await draft.blob.arrayBuffer());
		return {
			bytesMatch:
				original.length === stored.length &&
				original.every((byte, i) => byte === stored[i]),
			width: draft.width,
			height: draft.height,
			settings: state.nativePhotoSettings,
		};
	});
	expect(nativePhotoIsUnchanged).toEqual({
		bytesMatch: true,
		width: 4032,
		height: 3024,
		settings: { imageWidth: 4032, imageHeight: 3024 },
	});
});

test("capture, label annotation, and restore after refresh", async ({
	page,
}) => {
	const runtimeErrors: string[] = [];
	const beforeUnloadDialogs: string[] = [];
	page.on("dialog", async (dialog) => {
		beforeUnloadDialogs.push(dialog.type());
		await dialog.accept();
	});
	let retiredPhotoUrl: string | null = null;
	page.on("pageerror", (error) =>
		runtimeErrors.push(error.stack ?? error.message),
	);
	page.on("console", (message) => {
		if (
			message.type() === "error" &&
			!message.text().startsWith("Failed to load resource:")
		) {
			runtimeErrors.push(message.text());
		}
	});
	page.on("requestfailed", (request) => {
		const failure = request.failure()?.errorText ?? "Unknown failure";
		if (failure === "net::ERR_ABORTED") return;
		if (
			request.url() === retiredPhotoUrl &&
			failure === "net::ERR_FILE_NOT_FOUND"
		)
			return;
		runtimeErrors.push(`${request.url()}: ${failure}`);
	});
	page.on("response", (response) => {
		if (response.status() >= 400)
			runtimeErrors.push(`HTTP ${response.status()}: ${response.url()}`);
	});

	await installSyntheticCamera(page);
	await page.setViewportSize({ width: 390, height: 844 });

	await page.goto("/capture");
	await expect(
		page.getByRole("button", { name: "Start camera" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	const firstPhoto = page.getByAltText("Captured scene");
	await expect(firstPhoto).toHaveJSProperty("complete", true);
	await expect
		.poll(() =>
			firstPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth),
		)
		.toBe(640);
	const capturedPixel = await firstPhoto.evaluate((image: HTMLImageElement) => {
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Could not inspect captured photo");
		context.drawImage(image, 320, 240, 1, 1, 0, 0, 1, 1);
		return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
	});
	expect(capturedPixel.some((channel) => channel > 20)).toBe(true);
	retiredPhotoUrl = await firstPhoto.getAttribute("src");
	await page.getByRole("button", { name: "Retake photo" }).click();
	await expect(
		page.getByRole("button", { name: "Capture photo" }),
	).toBeVisible();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toHaveCount(0);
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	await expect(page.getByText("Sharpness", { exact: true })).toBeVisible();
	await expect(page.getByText("Lighting", { exact: true })).toBeVisible();
	await expect(page.getByText("Live focus", { exact: true })).toHaveCount(0);
	await expect(page.getByAltText("Captured scene")).toHaveCSS(
		"object-fit",
		"contain",
	);
	await page.getByRole("button", { name: "Continue to annotate" }).click();
	await expect(
		page.getByRole("region", { name: "Photo canvas" }),
	).toBeVisible();
	await expect(page.getByText("Sharpness", { exact: true })).toBeVisible();
	await expect(page.getByText("Lighting", { exact: true })).toBeVisible();
	await expect(page.getByText("Stability", { exact: true })).toBeVisible();

	const photo = page.getByAltText("Captured scene");
	await expect(photo).toBeVisible();
	await expect(photo).toHaveJSProperty("naturalWidth", 640);
	const bounds = await photo.boundingBox();
	expect(bounds).not.toBeNull();
	if (!bounds) throw new Error("Captured photo has no visible bounds");

	await page.mouse.move(
		bounds.x + bounds.width * 0.2,
		bounds.y + bounds.height * 0.2,
	);
	await page.mouse.down();
	await page.mouse.move(
		bounds.x + bounds.width * 0.65,
		bounds.y + bounds.height * 0.65,
	);
	await page.mouse.up();

	const labelEditor = page.getByRole("form", { name: "Edit annotation label" });
	await expect(labelEditor).toBeVisible();
	await expect(labelEditor.getByText("1", { exact: true })).toBeVisible();
	await labelEditor
		.getByRole("textbox", { name: "Annotation label" })
		.fill("Crack near mounting hole");
	await labelEditor.getByRole("button", { name: "Save label" }).click();
	await expect(
		page.getByText("Changes saved for this session.", { exact: true }),
	).toBeVisible();
	await expect(
		page.getByRole("button", {
			name: "Edit label for annotation 1: Crack near mounting hole",
		}),
	).toBeVisible();

	await expect(
		page.getByText("Drag to draw · Tap a box to edit", { exact: true }),
	).toBeVisible();
	await expect(
		page.getByText(
			"Click a box to move or resize · Drag empty space to draw · Scroll to move around a zoomed photo",
			{ exact: true },
		),
	).toBeHidden();
	await expect(photo).toBeVisible();
	await expect(
		page.getByText("640 × 480", { exact: true }).first(),
	).toBeVisible();
	const canvasRegion = page.getByRole("region", { name: "Photo canvas" });
	const expandedCanvas = await canvasRegion.boundingBox();
	expect(expandedCanvas).not.toBeNull();
	if (!expandedCanvas) throw new Error("Photo canvas has no visible bounds");
	await page.getByRole("button", { name: "Collapse annotations" }).click();
	await expect(
		page.getByRole("button", { name: "Expand annotations" }),
	).toHaveAttribute("aria-expanded", "false");
	await expect
		.poll(async () => (await canvasRegion.boundingBox())?.height ?? 0)
		.toBeGreaterThan(expandedCanvas.height);
	await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
	await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Fit photo to view" }),
	).toBeVisible();
	await expect(
		page.getByRole("slider", { name: "Photo and annotation split" }),
	).toHaveCount(0);
	await page.setViewportSize({ width: 1280, height: 720 });
	await expect(
		page.getByText(
			"Click a box to move or resize · Drag empty space to draw · Scroll to move around a zoomed photo",
			{ exact: true },
		),
	).toBeVisible();
	await expect(
		page.getByText("Drag to draw · Tap a box to edit", { exact: true }),
	).toBeHidden();
	await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();

	const annotationRow = page.getByRole("button", {
		name: "Edit label for annotation 1: Crack near mounting hole",
	});
	const annotationId = await annotationRow.getAttribute("data-annotation-id");
	expect(annotationId).toBeTruthy();
	if (!annotationId) throw new Error("Annotation row has no annotation id");
	const annotationShape = page.locator(
		`.a9s-annotationlayer [data-id="${annotationId}"] rect.a9s-inner`,
	);
	const focusedControl = () =>
		page.evaluate(() => {
			const element = document.activeElement;
			if (!(element instanceof HTMLElement)) return "none";
			const label =
				element.getAttribute("aria-label") ?? element.textContent ?? "";
			return `${element.tagName}|${label.trim()}`;
		});
	await annotationRow.focus();
	await page.keyboard.press("Tab");
	await annotationRow.focus();
	await annotationRow.press("Enter");
	const annotationLabelInput = page.getByRole("textbox", {
		name: "Annotation label",
	});
	await expect.poll(focusedControl).toBe("TEXTAREA|Crack near mounting hole");
	await annotationLabelInput.press("Escape");
	await annotationRow.focus();
	const shapeXBeforeKeys = Number(await annotationShape.getAttribute("x"));
	await annotationRow.press("ArrowRight");
	await expect
		.poll(async () => Number(await annotationShape.getAttribute("x")))
		.toBeGreaterThan(shapeXBeforeKeys);
	const shapeWidthBeforeResize = Number(
		await annotationShape.getAttribute("width"),
	);
	await annotationRow.press("Shift+ArrowRight");
	await expect
		.poll(async () => Number(await annotationShape.getAttribute("width")))
		.toBeGreaterThan(shapeWidthBeforeResize);
	await expect(
		page.getByText("Changes saved for this session.", { exact: true }),
	).toBeVisible();

	await page.keyboard.press("Control+r");
	await page.reload();
	expect(beforeUnloadDialogs).toEqual([]);
	await expect(
		page.getByRole("button", {
			name: "Edit label for annotation 1: Crack near mounting hole",
		}),
	).toBeVisible();
	await page.goto("/");
	expect(beforeUnloadDialogs).toEqual(["beforeunload"]);
	await page.goBack();
	await expect(
		page.getByRole("button", {
			name: "Edit label for annotation 1: Crack near mounting hole",
		}),
	).toBeVisible();
	await expect(page.getByAltText("Captured scene")).toBeVisible();
	await expect(page.getByAltText("Captured scene")).toHaveJSProperty(
		"naturalWidth",
		640,
	);
	await expect(page.getByText("Sharpness", { exact: true })).toBeVisible();
	await expect(page.getByText("Lighting", { exact: true })).toBeVisible();
	const restoredAnnotation = page.getByRole("button", {
		name: "Edit label for annotation 1: Crack near mounting hole",
	});
	await restoredAnnotation.focus();
	await restoredAnnotation.press("Delete");
	const deleteDialog = page.getByRole("alertdialog", {
		name: "Delete annotation?",
	});
	await expect(deleteDialog).toBeVisible();
	await deleteDialog.getByRole("button", { name: "Delete" }).click();
	await expect(restoredAnnotation).toHaveCount(0);
	await expect(
		page.getByText("No annotations yet", { exact: true }),
	).toBeVisible();
	await expect(
		page.getByText("Changes saved for this session.", { exact: true }),
	).toBeVisible();
	await page.setViewportSize({ width: 320, height: 568 });
	const inspector = page.getByRole("complementary", {
		name: "Photo inspector",
	});
	await page.getByRole("button", { name: "Collapse annotations" }).click();
	await inspector.hover();
	await page.mouse.wheel(0, 800);
	await expect
		.poll(() => inspector.evaluate((element) => element.scrollTop))
		.toBeGreaterThan(0);
	const inspectorBounds = await inspector.boundingBox();
	const stabilityBounds = await page
		.getByText("Stability", { exact: true })
		.boundingBox();
	expect(inspectorBounds).not.toBeNull();
	expect(stabilityBounds).not.toBeNull();
	if (!inspectorBounds || !stabilityBounds) {
		throw new Error("Photo details are not measurable on the short viewport");
	}
	expect(stabilityBounds.y).toBeGreaterThanOrEqual(inspectorBounds.y);
	expect(stabilityBounds.y + stabilityBounds.height).toBeLessThanOrEqual(
		inspectorBounds.y + inspectorBounds.height,
	);
	await page.reload();
	expect(beforeUnloadDialogs).toEqual(["beforeunload"]);
	expect(runtimeErrors).toEqual([]);
});

test("touch draws and moves an annotation on the photo", async ({ page }) => {
	await installSyntheticCamera(page);
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setDeviceMetricsOverride", {
		width: 390,
		height: 844,
		deviceScaleFactor: 1,
		mobile: true,
	});
	await cdp.send("Emulation.setTouchEmulationEnabled", {
		enabled: true,
		maxTouchPoints: 1,
	});
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();
	await page.getByRole("button", { name: "Continue to annotate" }).click();
	await expect(
		page.getByRole("region", { name: "Photo canvas" }),
	).toBeVisible();
	await page.evaluate(() => {
		document
			.querySelector('[aria-label="Photo canvas"]')
			?.parentElement?.scrollTo(0, 0);
	});

	const photo = page.getByAltText("Captured scene");
	await expect(photo).toBeVisible();
	const photoBounds = await photo.boundingBox();
	expect(photoBounds).not.toBeNull();
	if (!photoBounds) throw new Error("Captured photo has no visible bounds");
	const touch = async (
		type: "touchStart" | "touchMove" | "touchEnd",
		x?: number,
		y?: number,
	) =>
		cdp.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: x === undefined || y === undefined ? [] : [{ x, y }],
		});
	const start = {
		x: photoBounds.x + photoBounds.width * 0.44,
		y: photoBounds.y + photoBounds.height * 0.75,
	};
	const end = {
		x: start.x + photoBounds.width * 0.1,
		y: start.y + photoBounds.height * 0.12,
	};
	await touch("touchStart", start.x, start.y);
	await touch("touchMove", end.x, end.y);
	await touch("touchEnd");

	const labelEditor = page.getByRole("form", { name: "Edit annotation label" });
	await expect(labelEditor).toBeVisible();
	await labelEditor
		.getByRole("textbox", { name: "Annotation label" })
		.fill("Touch-marked crack");
	await labelEditor.getByRole("button", { name: "Save label" }).click();
	await expect(
		page.getByText("Changes saved for this session.", { exact: true }),
	).toBeVisible();
	const annotationRow = page.getByRole("button", {
		name: "Edit label for annotation 1: Touch-marked crack",
	});
	const annotationId = await annotationRow.getAttribute("data-annotation-id");
	expect(annotationId).toBeTruthy();
	if (!annotationId) throw new Error("Annotation row has no annotation id");
	const annotationShape = page.locator(
		`.a9s-annotationlayer [data-id="${annotationId}"] rect.a9s-inner`,
	);
	const beforeMove = await annotationShape.boundingBox();
	expect(beforeMove).not.toBeNull();
	if (!beforeMove) throw new Error("Touch annotation has no visible bounds");
	const touchStart = {
		x: beforeMove.x + beforeMove.width / 2,
		y: beforeMove.y + beforeMove.height / 2,
	};
	await touch("touchStart", touchStart.x, touchStart.y);
	await touch("touchMove", touchStart.x + 35, touchStart.y + 35);
	await touch("touchEnd");
	await expect
		.poll(async () => (await annotationShape.boundingBox())?.x ?? 0)
		.toBeGreaterThan(beforeMove.x + 10);
	await expect
		.poll(async () => (await annotationShape.boundingBox())?.y ?? 0)
		.toBeGreaterThan(beforeMove.y + 10);
	await expect(
		page.getByRole("button", {
			name: "Edit label for annotation 1: Touch-marked crack",
		}),
	).toHaveCount(1);
	await cdp.detach();
});

test("torch remains unknown when browser omits its actual setting", async ({
	page,
}) => {
	await installSyntheticCamera(page, false, true, false, false, false, true);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();

	const torch = page.getByRole("button", {
		name: "Request torch on (state unknown)",
	});
	await expect(torch).toHaveAttribute("aria-pressed", "mixed");
	await torch.click();
	await expect(
		page.getByText(
			"Torch state unavailable. You can request on or off, or stop the camera.",
		),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Request torch off (state unknown)" }),
	).toHaveAttribute("aria-pressed", "mixed");
	expect(await page.evaluate(() => window.cameraFixtureState?.torch)).toBe(
		true,
	);
});

test("torch reports a confirmed state when the device ignores a request", async ({
	page,
}) => {
	await installSyntheticCamera(
		page,
		false,
		true,
		false,
		false,
		false,
		false,
		true,
	);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page
		.getByRole("button", { name: "Turn torch on", exact: true })
		.click();
	await expect(
		page.getByRole("button", { name: "Turn torch on", exact: true }),
	).toHaveAttribute("aria-pressed", "false");
	await expect(page.locator("#camera-control-message")).toContainText(
		"camera reports the torch is still off",
	);
});

test("torch acknowledges immediately but reports only confirmed hardware state", async ({
	page,
}) => {
	await installSyntheticCamera(page, false, true);
	await page.goto("/capture");
	await expect(
		page.getByRole("button", { name: "Start camera" }),
	).toBeVisible();
	await page.getByRole("button", { name: "Start camera" }).click();

	await page.evaluate(() => {
		if (window.cameraFixtureState) window.cameraFixtureState.holdTorch = true;
	});
	await page
		.getByRole("button", { name: "Turn torch on", exact: true })
		.click();
	const pending = page.getByRole("button", { name: "Turning torch on…" });
	await expect(pending).toHaveAttribute("aria-pressed", "false");
	await expect(pending).toHaveAttribute("aria-busy", "true");
	await expect(pending).toBeDisabled();
	expect(await page.evaluate(() => window.cameraFixtureState?.torch)).toBe(
		false,
	);
	await page.evaluate(() => window.cameraFixtureState?.releaseTorch?.());

	const torchOff = page.getByRole("button", {
		name: "Turn torch off",
		exact: true,
	});
	await expect(torchOff).toHaveAttribute("aria-pressed", "true");
	await expect(torchOff).toBeEnabled();
	expect(await page.evaluate(() => window.cameraFixtureState?.torch)).toBe(
		true,
	);
	await torchOff.click();
	const turningOff = page.getByRole("button", { name: "Turning torch off…" });
	await expect(turningOff).toHaveAttribute("aria-pressed", "true");
	expect(
		await page.evaluate(() => window.cameraFixtureState?.lastTorchConstraints),
	).toMatchObject({
		width: { ideal: 640 },
		height: { ideal: 480 },
		advanced: [{ torch: false }],
	});
	await page.evaluate(() => window.cameraFixtureState?.releaseTorch?.());
	await expect(
		page.getByRole("button", { name: "Turn torch on", exact: true }),
	).toHaveAttribute("aria-pressed", "false");

	await page.evaluate(() => {
		if (window.cameraFixtureState) {
			window.cameraFixtureState.holdTorch = false;
			window.cameraFixtureState.rejectTorch = true;
		}
	});
	await page
		.getByRole("button", { name: "Turn torch on", exact: true })
		.click();
	await expect(
		page.getByRole("button", { name: "Turn torch on", exact: true }),
	).toHaveAttribute("aria-pressed", "false");
	await expect(page.getByRole("alert").first()).toHaveText(
		/Torch could not be changed/,
	);
});
