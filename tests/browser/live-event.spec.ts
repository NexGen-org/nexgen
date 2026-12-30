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
		page.on("request", (request) => {
			if (request.url().endsWith("/v0.1/events"))
				ids.push(request.postDataJSON().binding.viewId);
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
		failNext = true;
		await button.click();
		await expect(status).toHaveText(
			"一覧を取得できませんでした。新しい一覧の取得を明示的に実行してください。",
		);
		await expect(product).toHaveCount(0);
		expect(opens).toBe(3);
		expect(new Set(ids).size).toBe(3);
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
