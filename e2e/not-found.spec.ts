import { expect, test } from "@playwright/test";

test("unmatched path renders the 404 page", async ({ page }) => {
	const runtimeErrors: string[] = [];
	page.on("pageerror", (error) => runtimeErrors.push(error.message));

	await page.goto("/does-not-exist");

	await expect(
		page.getByRole("heading", { name: "Page not found." }),
	).toBeVisible();
	await expect(
		page.getByRole("link", { name: "Return to Annotarama" }),
	).toBeVisible();
	expect(runtimeErrors).toEqual([]);
});
