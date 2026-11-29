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

const pinchPhoto = async (
	photo: Locator,
	startDistance: number,
	endDistance: number,
) => {
	await photo.evaluate(
		(image, distances) => {
			const bounds = image.getBoundingClientRect();
			const centerX = bounds.left + bounds.width / 2;
			const centerY = bounds.top + bounds.height / 2;
			const touchAt = (identifier: number, x: number) =>
				new Touch({
					identifier,
					target: image,
					clientX: x,
					clientY: centerY,
				});
			const dispatch = (type: string, distance: number) =>
				image.dispatchEvent(
					new TouchEvent(type, {
						bubbles: true,
						cancelable: true,
						touches:
							distance > 0
								? [
										touchAt(1, centerX - distance / 2),
										touchAt(2, centerX + distance / 2),
									]
								: [],
					}),
				);
			dispatch("touchstart", distances.start);
			dispatch("touchmove", distances.end);
			dispatch("touchend", 0);
		},
		{ start: startDistance, end: endDistance },
	);
};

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

const expectAligned = async (
	photo: Locator,
	annotation: Locator,
	expected: RelativeBounds,
) => {
	const deviation = (actual: RelativeBounds) =>
		Math.max(
			Math.abs(actual.x - expected.x),
			Math.abs(actual.y - expected.y),
			Math.abs(actual.width - expected.width),
			Math.abs(actual.height - expected.height),
		);
	await expect
		.poll(async () => deviation(await getRelativeBounds(photo, annotation)))
		.toBeLessThanOrEqual(0.01);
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
	await expectAligned(photo, annotation, initial);

	await page.setViewportSize({ width: 1280, height: 800 });
	await page.getByRole("button", { name: "Zoom in" }).click();
	await expect(page.getByText("125%", { exact: true })).toBeVisible();
	await expectAligned(photo, annotation, initial);

	await page.getByRole("button", { name: "Fit photo to view" }).click();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(page.getByRole("button", { name: "Zoom out" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Fit photo to view" }),
	).toHaveText("Fit");
	await page.getByRole("button", { name: "Zoom in" }).click();
	await expect(page.getByText("125%", { exact: true })).toBeVisible();
	await page.getByRole("button", { name: "Fit photo to view" }).click();
	await expect(page.getByText("100%", { exact: true })).toBeVisible();
	const readWidth = () => photo.evaluate((image) => image.clientWidth);
	await expect.poll(readWidth).toBeLessThan(400);
	const fittedWidth = await readWidth();
	await pinchPhoto(photo, fittedWidth * 0.4, fittedWidth * 1.4);
	await expect.poll(readWidth).toBeGreaterThan(fittedWidth * 1.8);
	await expectAligned(photo, annotation, initial);
	await expect(page.locator(".a9s-annotationlayer [data-id]")).toHaveCount(1);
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

test("mobile gesture help expands without taking canvas space by default", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 568 });
	await captureAndOpenEditor(page);
	await expect(
		page.getByText("Drag to draw · Tap a box to edit", { exact: true }),
	).toBeVisible();
	const canvas = page.getByRole("region", { name: "Photo canvas" });
	const initialHeight = await canvas.evaluate(
		(element) => element.clientHeight,
	);
	await page.getByText("Help", { exact: true }).click();
	await expect(
		page.getByText(/Pinch to zoom\. Drag empty space to draw\./),
	).toBeVisible();
	await expect(canvas).toHaveJSProperty("clientHeight", initialHeight);
});

test("mobile inspector sizes to its panels instead of reserving dead space", async ({
	page,
}) => {
	await page.setViewportSize({ width: 320, height: 568 });
	await captureAndOpenEditor(page);
	await drawAnnotation(page, "Mobile check");
	await page.keyboard.press("Escape");

	const inspector = page.getByRole("complementary", {
		name: "Photo inspector",
	});
	const expectNoDeadSpace = async () => {
		const gap = await inspector.evaluate((element) => {
			const panels = [...element.querySelectorAll(":scope > div > *")];
			const contentBottom = Math.max(
				...panels.map((panel) => panel.getBoundingClientRect().bottom),
			);
			return Math.round(element.getBoundingClientRect().bottom - contentBottom);
		});
		expect(gap).toBeLessThanOrEqual(1);
	};

	await expectNoDeadSpace();

	await page
		.getByRole("button", { name: "Collapse annotations" })
		.dispatchEvent("click");
	await expect(
		page.getByRole("button", { name: "Expand annotations" }),
	).toBeVisible();
	await expectNoDeadSpace();

	const collapsedBounds = await inspector.boundingBox();
	expect(collapsedBounds?.height ?? 0).toBeLessThanOrEqual(120);
	expect(
		await page.evaluate(() => document.documentElement.scrollHeight),
	).toBeLessThanOrEqual(await page.evaluate(() => window.innerHeight));
});
