import { expect, test } from "@playwright/test";
import { installSyntheticCamera } from "./camera-fixture";

test("capture, label annotation, and restore after refresh", async ({ page }) => {
	const runtimeErrors: string[] = [];
	let retiredPhotoUrl: string | null = null;
	page.on("pageerror", (error) => runtimeErrors.push(error.stack ?? error.message));
	page.on("console", (message) => {
		if (message.type() === "error" && !message.text().startsWith("Failed to load resource:")) {
			runtimeErrors.push(message.text());
		}
	});
	page.on("requestfailed", (request) => {
		const failure = request.failure()?.errorText ?? "Unknown failure";
		if (failure === "net::ERR_ABORTED") return;
		if (request.url() === retiredPhotoUrl && failure === "net::ERR_FILE_NOT_FOUND") return;
		runtimeErrors.push(`${request.url()}: ${failure}`);
	});
	page.on("response", (response) => {
		if (response.status() >= 400) runtimeErrors.push(`HTTP ${response.status()}: ${response.url()}`);
	});

	await installSyntheticCamera(page);

	await page.goto("/capture");
	await expect(page.getByRole("button", { name: "Start camera" })).toBeVisible();
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(page.getByRole("heading", { name: /Photo quality/ })).toBeVisible();
	const firstPhoto = page.getByAltText("Captured scene");
	await expect(firstPhoto).toHaveJSProperty("complete", true);
	await expect.poll(() => firstPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(640);
	retiredPhotoUrl = await firstPhoto.getAttribute("src");
	await page.getByRole("button", { name: "Retake photo" }).click();
	await expect(page.getByRole("button", { name: "Capture photo" })).toBeVisible();
	await expect(page.getByRole("heading", { name: /Photo quality/ })).toHaveCount(0);
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(page.getByRole("heading", { name: /Photo quality/ })).toBeVisible();
	await expect(page.getByText("Sharpness", { exact: true })).toBeVisible();
	await expect(page.getByText("Lighting", { exact: true })).toBeVisible();
	await expect(page.getByText("Live focus", { exact: true })).toHaveCount(0);
	await expect(page.getByAltText("Captured scene")).toHaveCSS("object-fit", "contain");
	await page.getByRole("button", { name: "Continue to annotate" }).click();
	await expect(page.getByRole("region", { name: "Photo canvas" })).toBeVisible();
	await expect(page.getByText("Sharpness", { exact: true })).toBeVisible();
	await expect(page.getByText("Lighting", { exact: true })).toBeVisible();

	const photo = page.getByAltText("Captured scene");
	await expect(photo).toBeVisible();
	await expect(photo).toHaveJSProperty("naturalWidth", 640);
	const bounds = await photo.boundingBox();
	expect(bounds).not.toBeNull();
	if (!bounds) throw new Error("Captured photo has no visible bounds");

	await page.mouse.move(bounds.x + bounds.width * 0.2, bounds.y + bounds.height * 0.2);
	await page.mouse.down();
	await page.mouse.move(bounds.x + bounds.width * 0.65, bounds.y + bounds.height * 0.65);
	await page.mouse.up();

	const labelEditor = page.getByRole("form", { name: "Edit annotation label" });
	await expect(labelEditor).toBeVisible();
	await expect(labelEditor.getByText("1", { exact: true })).toBeVisible();
	await labelEditor.getByRole("textbox", { name: "Annotation label" }).fill("Crack near mounting hole");
	await labelEditor.getByRole("button", { name: "Save label" }).click();
	const saveStatus = page.getByText("Saving changes…", { exact: true });
	await expect(saveStatus).toBeVisible();
	await expect(page.getByText("Changes saved for this session.", { exact: true })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Edit label for annotation 1: Crack near mounting hole" }),
	).toBeVisible();

	await page.setViewportSize({ width: 390, height: 844 });
	await expect(page.getByText("Pinch out/in to zoom · Draw: drag empty space · Move: drag an existing box · Resize: tap a box, then drag a handle", { exact: true })).toBeVisible();
	await expect(page.getByText("Click a box to move or resize · Drag empty space to draw", { exact: true })).toBeHidden();
	await expect(photo).toBeVisible();
	await expect(page.getByText("640 × 480", { exact: true }).first()).toBeVisible();
	const canvasRegion = page.getByRole("region", { name: "Photo canvas" });
	const expandedCanvas = await canvasRegion.boundingBox();
	expect(expandedCanvas).not.toBeNull();
	if (!expandedCanvas) throw new Error("Photo canvas has no visible bounds");
	await page.getByRole("button", { name: "Collapse annotations" }).click();
	await expect(page.getByRole("button", { name: "Expand annotations" })).toHaveAttribute(
		"aria-expanded",
		"false",
	);
	await expect
		.poll(async () => (await canvasRegion.boundingBox())?.height ?? 0)
		.toBeGreaterThan(expandedCanvas.height);
	await expect(page.getByRole("button", { name: "Zoom in" })).toBeHidden();
	await expect(page.getByRole("button", { name: "Zoom out" })).toBeHidden();
	await expect(page.getByRole("button", { name: "Fit photo to view" })).toBeHidden();
	await expect(page.getByRole("slider", { name: "Photo and annotation split" })).toHaveCount(0);
	await page.setViewportSize({ width: 1280, height: 720 });
	await expect(page.getByText("Click a box to move or resize · Drag empty space to draw", { exact: true })).toBeVisible();
	await expect(page.getByText("Pinch out/in to zoom · Draw: drag empty space · Move: drag an existing box · Resize: tap a box, then drag a handle", { exact: true })).toBeHidden();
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
	await annotationRow.focus();
	const shapeBeforeKeys = await annotationShape.boundingBox();
	expect(shapeBeforeKeys).not.toBeNull();
	if (!shapeBeforeKeys) throw new Error("Annotation has no visible bounds");
	await annotationRow.press("ArrowRight");
	await expect.poll(async () => (await annotationShape.boundingBox())?.x ?? 0).toBeGreaterThan(shapeBeforeKeys.x);
	const movedShape = await annotationShape.boundingBox();
	expect(movedShape).not.toBeNull();
	if (!movedShape) throw new Error("Moved annotation has no visible bounds");
	await annotationRow.press("Shift+ArrowRight");
	await expect.poll(async () => (await annotationShape.boundingBox())?.width ?? 0).toBeGreaterThan(movedShape.width);
	await expect(page.getByText("Changes saved for this session.", { exact: true })).toBeVisible();

	await page.reload();
	await expect(page.getByRole("button", { name: "Edit label for annotation 1: Crack near mounting hole" })).toBeVisible();
	await expect(page.getByAltText("Captured scene")).toBeVisible();
	await expect(page.getByAltText("Captured scene")).toHaveJSProperty("naturalWidth", 640);
	await expect(page.getByText("Sharpness", { exact: true })).toBeVisible();
	await expect(page.getByText("Lighting", { exact: true })).toBeVisible();
	const restoredAnnotation = page.getByRole("button", {
		name: "Edit label for annotation 1: Crack near mounting hole",
	});
	await restoredAnnotation.focus();
	await restoredAnnotation.press("Delete");
	const deleteDialog = page.getByRole("alertdialog", { name: "Delete annotation?" });
	await expect(deleteDialog).toBeVisible();
	await deleteDialog.getByRole("button", { name: "Delete" }).click();
	await expect(restoredAnnotation).toHaveCount(0);
	await expect(page.getByText("No annotations yet", { exact: true })).toBeVisible();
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
	await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(page.getByRole("heading", { name: /Photo quality/ })).toBeVisible();
	await page.getByRole("button", { name: "Continue to annotate" }).click();
	await expect(page.getByRole("region", { name: "Photo canvas" })).toBeVisible();
	await page.evaluate(() => {
		document.querySelector('[aria-label="Photo canvas"]')?.parentElement?.scrollTo(0, 0);
	});

	const photo = page.getByAltText("Captured scene");
	await expect(photo).toBeVisible();
	const photoBounds = await photo.boundingBox();
	expect(photoBounds).not.toBeNull();
	if (!photoBounds) throw new Error("Captured photo has no visible bounds");
	const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
		cdp.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: x === undefined || y === undefined ? [] : [{ x, y }],
		});
	const start = { x: photoBounds.x + photoBounds.width * 0.44, y: photoBounds.y + photoBounds.height * 0.75 };
	const end = { x: start.x + photoBounds.width * 0.1, y: start.y + photoBounds.height * 0.12 };
	await touch("touchStart", start.x, start.y);
	await touch("touchMove", end.x, end.y);
	await touch("touchEnd");

	const labelEditor = page.getByRole("form", { name: "Edit annotation label" });
	await expect(labelEditor).toBeVisible();
	await labelEditor.getByRole("textbox", { name: "Annotation label" }).fill("Touch-marked crack");
	await labelEditor.getByRole("button", { name: "Save label" }).click();
	await expect(page.getByText("Changes saved for this session.", { exact: true })).toBeVisible();
	const annotationRow = page.getByRole("button", { name: "Edit label for annotation 1: Touch-marked crack" });
	const annotationId = await annotationRow.getAttribute("data-annotation-id");
	expect(annotationId).toBeTruthy();
	if (!annotationId) throw new Error("Annotation row has no annotation id");
	const annotationShape = page.locator(`.a9s-annotationlayer [data-id="${annotationId}"] rect.a9s-inner`);
	const beforeMove = await annotationShape.boundingBox();
	expect(beforeMove).not.toBeNull();
	if (!beforeMove) throw new Error("Touch annotation has no visible bounds");
	const touchStart = { x: beforeMove.x + beforeMove.width / 2, y: beforeMove.y + beforeMove.height / 2 };
	await touch("touchStart", touchStart.x, touchStart.y);
	await touch("touchMove", touchStart.x + 35, touchStart.y + 35);
	await touch("touchEnd");
	await expect.poll(async () => (await annotationShape.boundingBox())?.x ?? 0).toBeGreaterThan(beforeMove.x + 10);
	await expect.poll(async () => (await annotationShape.boundingBox())?.y ?? 0).toBeGreaterThan(beforeMove.y + 10);
	await expect(page.getByRole("button", { name: "Edit label for annotation 1: Touch-marked crack" })).toHaveCount(1);
	await cdp.detach();
});
