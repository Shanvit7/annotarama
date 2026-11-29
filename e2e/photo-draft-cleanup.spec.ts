import { expect, test } from "@playwright/test";
import { installSyntheticCamera } from "./camera-fixture";

test("closed-tab and 30-day photo drafts are cleaned on next visit", async ({
	page,
	context,
}) => {
	await installSyntheticCamera(page);
	await page.goto("/capture");
	await page.getByRole("button", { name: "Start camera" }).click();
	await page.getByRole("button", { name: "Capture photo" }).click();
	await expect(
		page.getByRole("heading", { name: /Photo quality/ }),
	).toBeVisible();

	const ids = await page.evaluate(async () => {
		const sessionId = sessionStorage.getItem("annotarama:photo-session");
		if (!sessionId) throw new Error("Photo session was not created");
		const database = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open("annotarama-photo-drafts");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const draft = await new Promise<Record<string, unknown> | undefined>(
			(resolve, reject) => {
				const request = database
					.transaction("drafts")
					.objectStore("drafts")
					.get(sessionId);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			},
		);
		if (!draft) throw new Error("Captured photo was not saved");
		const expiredId = `${sessionId}:expired-e2e`;
		const transaction = database.transaction("drafts", "readwrite");
		transaction.objectStore("drafts").put({
			...draft,
			id: expiredId,
			updatedAt: Date.now() - 31 * 24 * 60 * 60 * 1000,
		});
		await new Promise<void>((resolve, reject) => {
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error);
		});
		database.close();
		return { sessionId, expiredId };
	});

	await page.close();
	const nextPage = await context.newPage();
	await nextPage.addInitScript((sessionId) => {
		const marker = `annotarama:pending-photo-deletion:${sessionId}`;
		const queuedAt = localStorage.getItem(marker);
		window.name = queuedAt ? "cleanup-marker-found" : "cleanup-marker-missing";
		if (queuedAt) localStorage.setItem(marker, String(Date.now() - 6_000));
	}, ids.sessionId);
	await nextPage.goto("/");
	await expect
		.poll(() => nextPage.evaluate(() => window.name))
		.toBe("cleanup-marker-found");
	await nextPage.waitForFunction(async ({ sessionId, expiredId }) => {
		const database = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open("annotarama-photo-drafts");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const store = database.transaction("drafts").objectStore("drafts");
		const get = (id: string) =>
			new Promise((resolve, reject) => {
				const request = store.get(id);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
		const [closedTabDraft, expiredDraft] = await Promise.all([
			get(sessionId),
			get(expiredId),
		]);
		database.close();
		return !closedTabDraft && !expiredDraft;
	}, ids);
	await expect
		.poll(() =>
			nextPage.evaluate(
				(id) => localStorage.getItem(`annotarama:pending-photo-deletion:${id}`),
				ids.sessionId,
			),
		)
		.toBeNull();
});
