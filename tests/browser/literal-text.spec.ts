import { expect, test } from "@playwright/test";

test("actual SDK renders literal text without link, HTML or external request", async ({
	page,
}) => {
	const external: string[] = [];
	await page.route("**/*", async (route) => {
		if (!route.request().url().startsWith("http://127.0.0.1:4173/")) {
			external.push(route.request().url());
			await route.abort();
		} else await route.continue();
	});
	await page.goto("/");
	const text = page.getByTestId("literal-text");
	await expect(text).toHaveCount(6);
	expect(await text.allTextContents()).toEqual([
		"**bold** [link](https://invalid.example/)",
		"<img src='https://invalid.example/pixel'>",
		"Unicode 日本語 🧪\n改行",
		"",
		"0",
		"false",
	]);
	await expect(page.locator("a,img,strong")).toHaveCount(0);
	await expect(text.nth(2)).toBeVisible();
	expect(external).toEqual([]);
});
