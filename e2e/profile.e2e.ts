import { expect, test } from "@playwright/test";

test("My games shows the saved avatar beside You at a solo Yatzy table", async ({
	page,
}) => {
	const news = page.getByRole("dialog", {
		name: /^(New|Nieuw) in Arcade Club$/,
	});
	await page.addLocatorHandler(news, async () => {
		await news.getByRole("button", { name: /^(Close|Sluiten)$/ }).click();
	});
	// Both routes render buttons on the server before they handle clicks.
	async function open(path: string) {
		await page.goto(path);
		await page.waitForFunction(
			() => (window as Window & { Clerk?: { loaded: boolean } }).Clerk?.loaded,
		);
	}

	await open("/sign-in?redirect=%2Fdashboard");
	await page.getByRole("button", { name: /Dev: log in as test user/ }).click();
	await expect(page).toHaveURL(/\/dashboard\/?$/);
	// Guests also have a picker. Wait for the signed-in profile.
	await expect(page.getByText(/^(Playing since|Speelt sinds) /i)).toBeVisible();

	const change = page.getByRole("button", {
		name: /^(Change avatar|Avatar wijzigen)$/,
	});
	await change.click();
	const picker = page.getByRole("dialog");
	const choice = picker
		.getByRole("button", { name: /^(Fox|Owl|Vos|Uil)$/, pressed: false })
		.first();
	const src = await choice.locator("img").getAttribute("src");
	if (!src) throw new Error("Missing avatar preview");
	await choice.click();
	await picker.getByRole("button", { name: /^(Save|Bewaren)$/ }).click();
	await expect(picker).toBeHidden();
	await expect(change.locator("img")).toHaveAttribute("src", src);

	await open("/dice/yatzy");
	await page
		.getByRole("button", { name: /Fewer opponents|Minder tegenstanders/ })
		.click();
	await expect(page.getByText(/^(Just you|Alleen jij)$/)).toBeVisible();
	await page
		.getByRole("button", { name: /^(Roll the dice|Gooien maar)$/ })
		.click();
	const avatar = page
		.getByRole("columnheader", { name: /^(You|Jij)$/ })
		.locator("img");
	await expect(avatar).toBeVisible();
	await expect(avatar).toHaveAttribute("src", src);
});
