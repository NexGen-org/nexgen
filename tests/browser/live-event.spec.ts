import { spawn } from "node:child_process";
import { serve } from "@hono/node-server";
import { expect, test } from "@playwright/test";
import { loadBrowseContracts } from "../../apps/engine-worker/src/local/browse-contracts.ts";
import { createDefaultEventApp } from "../../apps/engine-worker/src/local/default-event-app.ts";
import {
	compileEventChecks,
	type ErrorMapping,
} from "../../apps/engine-worker/src/local/event-contracts.ts";
import {
	loadLocalReadContracts,
	openPinnedSpecification,
} from "../../apps/engine-worker/src/local/local-contracts.ts";
import { LocalMockReadSession } from "../../apps/engine-worker/src/local/mock-read-session.ts";
import { DomainValidationError } from "../../packages/core/src/domain/registry.ts";

test("browser sends fresh default Events through Vite to real Engine and mock", async ({
	page,
}) => {
	const previous = process.env.NEXGEN_ENV;
	process.env.NEXGEN_ENV = "local";
	const child = spawn(
		process.execPath,
		["--experimental-strip-types", "tests/examples/commerce-mock.ts"],
		{ stdio: ["ignore", "pipe", "pipe"] },
	);
	let server: ReturnType<typeof serve> | undefined;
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
		const schema = openPinnedSpecification();
		let opens = 0,
			failNext = false;
		const app = createDefaultEventApp({
			origin: "http://127.0.0.1:4173",
			browse,
			surface,
			checks: compileEventChecks(schema),
			mapping: schema("event/error-mapping.json") as ErrorMapping,
			open: (domain, deadline) => {
				opens++;
				if (failNext) throw new DomainValidationError("MANIFEST_FETCH_FAILED");
				return LocalMockReadSession.open(
					() => registry,
					domain,
					port,
					validators,
					deadline,
				);
			},
		});
		server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 8789 });
		const running = server;
		await new Promise<void>((resolve, reject) => {
			running.once("error", reject);
			if (running.listening) resolve();
			else running.once("listening", resolve);
		});
		const ids: string[] = [];
		const activeRefs: string[] = [];
		page.on("request", (request) => {
			if (request.url().endsWith("/v0.1/events")) {
				const b = request.postDataJSON().binding;
				if (b.kind === "start") ids.push(b.viewId);
				else activeRefs.push(b.stateRef);
			}
		});
		await page.goto("/?live=1");
		const status = page.getByRole("status");
		const button = page.getByRole("button", { name: "新しい一覧を取得" });
		const product = page.getByText("商品名: Workstation", { exact: true });
		await expect(status).toHaveText("Engineから取得した一覧");
		await expect(product).toBeVisible();
		expect(opens).toBe(1);
		await button.click();
		await expect(status).toHaveText("Engineから取得した一覧");
		await expect(product).toBeVisible();
		expect(opens).toBe(2);
		expect(new Set(ids).size).toBe(2);
		await page.getByLabel("条件項目").selectOption("price");
		await page.getByLabel("比較条件").selectOption("lte");
		await page.getByLabel("条件値").fill("100000");
		await page
			.getByRole("button", { name: "新しい検索（条件を置き換える）" })
			.click();
		await expect(
			page.getByText("条件: 商品価格 lte 100000 JPY (一括)", { exact: true }),
		).toBeVisible();
		await expect(product).toHaveCount(0);
		await expect(
			page.getByText("商品名: Laptop 14", { exact: true }),
		).toBeVisible();
		expect(opens).toBe(3);
		await page.getByLabel("優先並び順").selectOption("price");
		await page.getByLabel("方向").selectOption("desc");
		await page
			.getByRole("button", { name: "並び順を変更（条件を維持）" })
			.click();
		await expect(
			page.getByText("優先並び順: 商品価格 降順", { exact: true }),
		).toBeVisible();
		const names = await page.getByTestId("literal-text").allTextContents();
		expect(names.filter((n) => n.startsWith("商品名:"))).toEqual([
			"商品名: Laptop 15",
			"商品名: Laptop 14",
		]);
		await expect(
			page.getByText("条件: 商品価格 lte 100000 JPY (一括)", { exact: true }),
		).toBeVisible();
		expect(opens).toBe(4);
		await page
			.getByRole("checkbox", { name: "record-001", exact: true })
			.check();
		await page
			.getByRole("checkbox", { name: "record-002", exact: true })
			.check();
		await page.getByRole("button", { name: "比較を表示" }).click();
		await expect(status).toHaveText("Engineから取得した比較");
		await expect(
			page.getByText("選択範囲: record-001 / record-002 / 件数 2", {
				exact: true,
			}),
		).toBeVisible();
		expect(
			(await page.getByTestId("literal-text").allTextContents()).filter((n) =>
				n.startsWith("商品名:"),
			),
		).toEqual(["商品名: Laptop 15", "商品名: Laptop 14"]);
		await expect(page.getByRole("checkbox")).toHaveCount(0);
		await button.click();
		await expect(status).toHaveText("Engineから取得した一覧");
		await page
			.getByRole("checkbox", { name: "record-002", exact: true })
			.check();
		await page.getByRole("button", { name: "詳細を表示" }).click();
		await expect(status).toHaveText("Engineから取得した詳細");
		await expect(
			page.getByText("商品名: Laptop 15", { exact: true }),
		).toBeVisible();
		await expect(
			page.getByText("商品名: Laptop 14", { exact: true }),
		).toHaveCount(0);
		await button.click();
		await expect(status).toHaveText("Engineから取得した一覧");
		await page.getByLabel("条件項目").selectOption("price");
		await page.getByLabel("比較条件").selectOption("lte");
		await page.getByLabel("条件値").fill("100");
		await page
			.getByRole("button", { name: "新しい検索（条件を置き換える）" })
			.click();
		await expect(page.getByText("該当なし", { exact: true })).toBeVisible();
		await expect(
			page.getByText("商品名: Laptop 14", { exact: true }),
		).toHaveCount(0);
		expect(opens).toBe(9);
		expect(activeRefs).toHaveLength(5);
		expect(new Set(activeRefs).size).toBe(3);
		failNext = true;
		await button.click();
		await expect(status).toHaveText(
			"一覧を取得できませんでした。新しい一覧の取得を明示的に実行してください。",
		);
		await expect(product).toHaveCount(0);
		expect(opens).toBe(10);
		expect(new Set(ids).size).toBe(5);
	} finally {
		if (server)
			await new Promise<void>((resolve) => server?.close(() => resolve()));
		if (child.exitCode === null)
			await new Promise<void>((resolve) => {
				child.once("exit", () => resolve());
				child.kill();
			});
		if (previous === undefined) delete process.env.NEXGEN_ENV;
		else process.env.NEXGEN_ENV = previous;
	}
});
