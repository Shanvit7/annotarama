import { expect, test } from "@playwright/test";

test("home illustration presents the callout as an annotation", async ({
	page,
}) => {
	await page.goto("/");

	const illustration = page.getByRole("img", {
		name: /^An illustrative annotation/,
	});
	await expect(illustration).toBeVisible();
	await expect(illustration).not.toHaveAccessibleName(/AI suggestion/);
});
