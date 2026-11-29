import { expect, type Locator, type Page, test } from "@playwright/test";
import { installSyntheticCamera } from "./camera-fixture";

const captureAndOpenEditor = async (page: Page) => {
	await installSyntheticCamera(page);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await page.getByRole("button", { name: "Continue to annotate" }).click();
	await expect(
		page.getByRole("region", { name: "Photo canvas" }),
	).toBeVisible();
};

const drawAnnotation = async (page: Page, label?: string) => {
	const photo = page.getByAltText("Captured scene");
	const bounds = await photo.boundingBox();
	expect(bounds).not.toBeNull();
	if (!bounds) throw new Error("Captured photo has no visible bounds");

	await page.mouse.move(
		bounds.x + bounds.width * 0.2,
		bounds.y + bounds.height * 0.2,
	);
	await page.mouse.down();
	await page.mouse.move(
		bounds.x + bounds.width * 0.6,
		bounds.y + bounds.height * 0.6,
	);
	await page.mouse.up();

	const labelEditor = page.getByRole("form", { name: "Edit annotation label" });
	await expect(labelEditor).toBeVisible();
	if (label) {
		await labelEditor
			.getByRole("textbox", { name: "Annotation label" })
			.fill(label);
		await labelEditor.getByRole("button", { name: "Save label" }).click();
	}
	await expect(
		page.getByText("Changes saved for this session.", { exact: true }),
	).toBeVisible();
};

type RelativeBounds = { x: number; y: number; width: number; height: number };

const getRelativeBounds = async (photo: Locator, annotation: Locator) => {
	const photoBounds = await photo.boundingBox();
	const annotationBounds = await annotation.boundingBox();
	expect(photoBounds).not.toBeNull();
	expect(annotationBounds).not.toBeNull();
	if (!photoBounds || !annotationBounds) {
		throw new Error("Photo or annotation has no visible bounds");
	}
	return {
		x: (annotationBounds.x - photoBounds.x) / photoBounds.width,
		y: (annotationBounds.y - photoBounds.y) / photoBounds.height,
		width: annotationBounds.width / photoBounds.width,
		height: annotationBounds.height / photoBounds.height,
	};
};

const expectAligned = (actual: RelativeBounds, expected: RelativeBounds) => {
	expect(actual.x).toBeCloseTo(expected.x, 2);
	expect(actual.y).toBeCloseTo(expected.y, 2);
	expect(actual.width).toBeCloseTo(expected.width, 2);
	expect(actual.height).toBeCloseTo(expected.height, 2);
};

test("annotation stays aligned through layout resize, button zoom, and pinch zoom", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await captureAndOpenEditor(page);
	await drawAnnotation(page, "Alignment check");

	const photo = page.getByAltText("Captured scene");
	const row = page.getByRole("button", {
		name: "Edit label for annotation 1: Alignment check",
	});
	const annotationId = await row.getAttribute("data-annotation-id");
	expect(annotationId).toBeTruthy();
	if (!annotationId) throw new Error("Annotation row has no annotation id");
	const annotation = page.locator(
		`.a9s-annotationlayer [data-id="${annotationId}"] rect.a9s-inner`,
	);
	const initial = await getRelativeBounds(photo, annotation);

	await page.setViewportSize({ width: 900, height: 800 });
	const resized = await getRelativeBounds(photo, annotation);
	expectAligned(resized, initial);

	await page.setViewportSize({ width: 1280, height: 800 });
	await page.getByRole("button", { name: "Zoom in" }).click();
	await expect(
		page.getByRole("button", { name: "Fit photo to view" }),
	).toHaveText("125%");
	const zoomed = await getRelativeBounds(photo, annotation);
	expectAligned(zoomed, initial);

	await page.getByRole("button", { name: "Fit photo to view" }).click();
	await page.setViewportSize({ width: 390, height: 844 });
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setTouchEmulationEnabled", {
		enabled: true,
		maxTouchPoints: 2,
	});
	const mobileBounds = await photo.boundingBox();
	expect(mobileBounds).not.toBeNull();
	if (!mobileBounds) throw new Error("Captured photo has no visible bounds");
	const centerX = mobileBounds.x + mobileBounds.width / 2;
	const centerY = mobileBounds.y + mobileBounds.height / 2;
	const initialWidth = mobileBounds.width;
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchStart",
		touchPoints: [
			{ id: 1, x: centerX - 20, y: centerY },
			{ id: 2, x: centerX + 20, y: centerY },
		],
	});
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchMove",
		touchPoints: [
			{ id: 1, x: centerX - 60, y: centerY },
			{ id: 2, x: centerX + 60, y: centerY },
		],
	});
	await cdp.send("Input.dispatchTouchEvent", {
		type: "touchEnd",
		touchPoints: [],
	});
	await expect
		.poll(() => photo.evaluate((image) => image.clientWidth))
		.toBeGreaterThan(initialWidth * 1.8);
	const pinched = await getRelativeBounds(photo, annotation);
	expectAligned(pinched, initial);
	await expect(page.locator(".a9s-annotationlayer [data-id]")).toHaveCount(1);
	await cdp.detach();
});

test("shows annotation save failure when its draft disappears", async ({
	page,
}) => {
	await captureAndOpenEditor(page);
	await drawAnnotation(page);

	const sessionId = await page.evaluate(() =>
		sessionStorage.getItem("annotarama:photo-session"),
	);
	expect(sessionId).toBeTruthy();
	if (!sessionId) throw new Error("Photo session was not created");
	await page.evaluate(async (id) => {
		const database = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open("annotarama-photo-drafts");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const transaction = database.transaction("drafts", "readwrite");
		transaction.objectStore("drafts").delete(id);
		await new Promise<void>((resolve, reject) => {
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error);
		});
		database.close();
	}, sessionId);

	const labelEditor = page.getByRole("form", { name: "Edit annotation label" });
	await labelEditor
		.getByRole("textbox", { name: "Annotation label" })
		.fill("Save should fail");
	await labelEditor.getByRole("button", { name: "Save label" }).click();
	await expect(
		page.getByText("Changes could not be saved on this tab.", { exact: true }),
	).toBeVisible();
});

test("unlabeled annotation does not trigger a leave-page warning", async ({
	page,
}) => {
	const dialogs: string[] = [];
	page.on("dialog", async (dialog) => {
		dialogs.push(dialog.type());
		await dialog.accept();
	});
	await captureAndOpenEditor(page);
	await drawAnnotation(page);
	await page.reload();
	await expect(
		page.getByRole("region", { name: "Photo canvas" }),
	).toBeVisible();
	await expect(
		page.getByText("Changes saved for this session.", { exact: true }),
	).toBeVisible();
	expect(dialogs).toEqual([]);
});
