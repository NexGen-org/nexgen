import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { loadLocalReadContracts } from "../../apps/engine-worker/src/local/local-contracts.ts";
import { loadBrowseContracts } from "../../apps/engine-worker/src/local/browse-contracts.ts";
import { LocalMockReadSession } from "../../apps/engine-worker/src/local/mock-read-session.ts";
import { runDefaultBrowse } from "../../apps/engine-worker/src/local/default-browse-session.ts";

test("actual SDK renders a validated default-browse snapshot of fresh HTTP results", async ({
	page,
}) => {
	const previous = process.env.NEXGEN_ENV;
	process.env.NEXGEN_ENV = "local";
	const path = "dist/local-browse-preview.json";
	const child = spawn(
		process.execPath,
		["--experimental-strip-types", "tests/examples/commerce-mock.ts"],
		{ stdio: ["ignore", "pipe", "pipe"] },
	);
	try {
		const port = await new Promise<number>((resolve, reject) => {
			let out = "";
			child.once("error", reject);
			child.once("exit", () => reject(new Error("Mock exited")));
			child.stdout?.on("data", (c) => {
				out += String(c);
				if (out.includes("\n")) {
					const n = Number(out.trim());
					if (Number.isInteger(n) && n > 0 && n <= 65535) resolve(n);
					else reject(new Error("Bad port"));
				}
			});
		});
		const { registry, validators } = loadLocalReadContracts();
		const { browse, surface } = loadBrowseContracts(validators);
		const session = await LocalMockReadSession.open(
			() => registry,
			"shop.example.com",
			port,
			validators,
		);
		const r = await runDefaultBrowse(session, browse, surface);
		expect(session.reads).toBe(1);
		mkdirSync("dist", { recursive: true });
		writeFileSync(path, JSON.stringify(r.surface));
		const requests: string[] = [];
		await page.route("**/*", async (route) => {
			if (!route.request().url().startsWith("http://127.0.0.1:4173/")) {
				requests.push(route.request().url());
				await route.abort();
			} else await route.continue();
		});
		await page.goto("/?browse=1");
		const text = page.getByTestId("literal-text");
		const slots = Object.values(r.surface.createSurface.dataModel.slots);
		await expect(text).toHaveCount(slots.length);
		expect(await text.allTextContents()).toEqual(slots);
		await expect(
			page.getByText("商品名: Workstation", { exact: true }),
		).toBeVisible();
		await expect(
			page.getByText("商品価格: 89800 JPY (一括)", { exact: true }),
		).toBeVisible();
		expect(requests).toEqual([]);
		await expect(page.locator("a,img")).toHaveCount(0);
		// Missing snapshot cannot fall back to the previous successful or Golden surface.
		rmSync(path, { force: true });
		await page.reload();
		await expect(text).toHaveCount(0);
		await expect(
			page.getByText(
				"ローカル検証スナップショットがありません。確認コマンドを実行してください。",
			),
		).toBeVisible();
	} finally {
		rmSync(path, { force: true });
		if (child.exitCode === null)
			await new Promise<void>((resolve) => {
				child.once("exit", () => resolve());
				child.kill();
			});
		if (previous === undefined) delete process.env.NEXGEN_ENV;
		else process.env.NEXGEN_ENV = previous;
	}
});
