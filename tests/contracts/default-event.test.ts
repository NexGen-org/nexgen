import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	compileBrowseContracts,
	compileSurfaceChecks,
} from "../../apps/engine-worker/src/local/browse-contracts.ts";
import { createDefaultEventApp } from "../../apps/engine-worker/src/local/default-event-app.ts";
import { compileEventChecks } from "../../apps/engine-worker/src/local/event-contracts.ts";
import {
	LocalMockReadSession,
	type ReadValidators,
} from "../../apps/engine-worker/src/local/mock-read-session.ts";
import {
	contractValidator,
	DomainValidationError,
	LocalRegistry,
	type RegistryDocument,
} from "../../packages/core/src/domain/registry.ts";
import { LOCAL_READ_PROFILE } from "../../packages/core/src/event/profile.ts";

const load = (p: string) =>
	JSON.parse(
		readFileSync(`.contracts/specification/specification/v0.1/${p}`, "utf8"),
	);
const res = load("resource/schemas/resource.schema.json"),
	intent = load("intent/schemas/intent.schema.json");
const def = (source: typeof res, key: string) => ({
	$defs: source.$defs,
	$ref: `#/$defs/${key}`,
});
const base: ReadValidators = {
	manifest: contractValidator(load("domain/schemas/manifest.schema.json")),
	dataSchema: contractValidator(def(res, "dataSchema")),
	semantics: contractValidator(def(res, "semantics")),
	intent: contractValidator(def(intent, "intentDefinition")),
	query: contractValidator(def(res, "query")),
	get: contractValidator(def(res, "get")),
	queryResult: contractValidator(def(res, "queryResult")),
	result: contractValidator(def(res, "result")),
};
const registry = LocalRegistry.load(
	readFileSync("config/local-resource-registry.json"),
	contractValidator<RegistryDocument>(
		load("domain/schemas/registry.schema.json"),
	),
);
const checks = compileEventChecks(load),
	mapping = load("event/error-mapping.json"),
	browse = compileBrowseContracts(load, base),
	surface = compileSurfaceChecks(load, (p) =>
		JSON.parse(readFileSync(`.contracts/a2ui/${p}`, "utf8")),
	);
const origin = "http://localhost:4173",
	token = () => randomBytes(24).toString("base64url");
let child: ChildProcess,
	server: ReturnType<typeof serve>,
	url: string,
	opens = 0,
	failNext = false;
let lastSession: LocalMockReadSession;
const getIds: string[] = [];
let corruptNextGet = false;
const originalGet = LocalMockReadSession.prototype.get;
beforeAll(async () => {
	LocalMockReadSession.prototype.get = async function (raw) {
		getIds.push(JSON.parse(new TextDecoder().decode(raw)).id);
		const out = await originalGet.call(this, raw);
		if (corruptNextGet) {
			corruptNextGet = false;
			return { ...out, data: { ...out.data, price: 120000 } };
		}
		return out;
	};
	child = spawn(
		process.execPath,
		["--experimental-strip-types", "tests/examples/commerce-mock.ts"],
		{ stdio: ["ignore", "pipe", "pipe"] },
	);
	const port = await new Promise<number>((resolve, reject) => {
		let out = "";
		child.once("error", reject);
		child.once("exit", () => reject(new Error("mock exited")));
		child.stdout?.on("data", (x) => {
			out += String(x);
			if (out.includes("\n")) {
				const n = Number(out.trim());
				if (Number.isInteger(n) && n > 0 && n <= 65535) resolve(n);
				else reject(new Error("bad port"));
			}
		});
	});
	const app = createDefaultEventApp({
		origin,
		checks,
		mapping,
		browse,
		surface,
		open: async (domain, deadline) => {
			opens++;
			if (failNext) {
				failNext = false;
				throw new DomainValidationError("MANIFEST_FETCH_FAILED");
			}
			lastSession = await LocalMockReadSession.open(
				() => registry,
				domain,
				port,
				base,
				deadline,
			);
			return lastSession;
		},
	});
	server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		if (server.listening) resolve();
		else server.once("listening", () => resolve());
	});
	const a = server.address();
	if (!a || typeof a === "string") throw new Error("missing address");
	url = `http://127.0.0.1:${a.port}`;
}, 10000);
afterAll(async () => {
	LocalMockReadSession.prototype.get = originalGet;
	if (server)
		await new Promise<void>((resolve) => server.close(() => resolve()));
	if (child && child.exitCode === null)
		await new Promise<void>((resolve) => {
			child.once("exit", () => resolve());
			child.kill();
		});
});
async function bootstrap() {
	const r = await fetch(`${url}/v0.1/session`, {
		method: "POST",
		headers: { Origin: origin, "Content-Type": "application/json" },
		body: "{}",
	});
	expect(r.status).toBe(200);
	expect(r.headers.get("cache-control")).toBe("no-store");
	const cookie = r.headers.get("set-cookie") ?? "";
	expect(cookie).toContain("HttpOnly");
	expect(cookie).toContain("SameSite=Strict");
	expect(cookie).not.toContain("Domain=");
	return {
		cookie: cookie.split(";")[0],
		csrf: (await r.json()).csrf as string,
	};
}
const makeEvent = () => ({
	specVersion: "0.1.0",
	eventVersion: "0.1.0",
	clientProfile: { ...LOCAL_READ_PROFILE },
	eventId: token(),
	type: "intent.default",
	binding: { kind: "start", viewId: token() },
	payload: { kind: "default", domainId: "shop.example.com" },
});
type Auth = Awaited<ReturnType<typeof bootstrap>>;
function send(
	auth: Auth,
	body: unknown,
	headers: Record<string, string> = {},
	raw = false,
) {
	return fetch(`${url}/v0.1/events`, {
		method: "POST",
		headers: {
			Origin: origin,
			"Content-Type": "application/json",
			Cookie: auth.cookie,
			"X-Nexgen-CSRF": auth.csrf,
			...headers,
		},
		body: raw ? String(body) : JSON.stringify(body),
		redirect: "manual",
	});
}
async function problem(r: Response, code: string, status: number) {
	expect(r.status).toBe(status);
	expect(r.headers.get("content-type")).toContain("application/problem+json");
	expect(r.headers.get("cache-control")).toBe("no-store");
	const x = await r.json();
	expect(x.code).toBe(code);
	expect(checks.problem(x)).toBe(true);
	expect(x).not.toHaveProperty("surface");
	return x;
}
describe("actual HTTP default Event ingress with owner and state reservation", () => {
	it("bootstrap then real browse, exact response and no internal data; one read and replay rejected", async () => {
		const a = await bootstrap(),
			e = makeEvent(),
			before = opens;
		const r = await send(a, e);
		expect(r.status).toBe(200);
		expect(r.headers.get("cache-control")).toBe("no-store");
		const out = await r.json();
		expect(checks.response(out)).toBe(true);
		expect(out.eventId).toBe(e.eventId);
		expect(out.controls.recordIds).toEqual([
			"record-001",
			"record-002",
			"record-003",
		]);
		expect(
			out.interaction.intents.map((i: { goal: string }) => i.goal),
		).toEqual(["browse", "search", "detail", "compare"]);
		expect(
			out.controls.navigation.map((n: { goal: string }) => n.goal),
		).toEqual(["detail", "compare"]);
		expect(Object.values(out.surface.createSurface.dataModel.slots)).toContain(
			"商品名: Workstation",
		);
		expect(out).not.toHaveProperty("context");
		expect(out).not.toHaveProperty("plan");
		expect(out).not.toHaveProperty("records");
		expect(opens - before).toBe(1);
		await problem(await send(a, e), "STATE_CONFLICT", 409);
		expect(opens - before).toBe(1);
		const e2 = makeEvent();
		e2.binding.viewId = e.binding.viewId;
		await problem(await send(a, e2), "STATE_CONFLICT", 409);
		const e3 = makeEvent();
		e3.eventId = e.eventId;
		await problem(await send(a, e3), "STATE_CONFLICT", 409);
		expect(opens - before).toBe(1);
	});
	it("denies no owner, incorrect CSRF or foreign Origin before Manifest", async () => {
		const a = await bootstrap(),
			e = makeEvent(),
			before = opens;
		await problem(await send(a, e, { Cookie: "" }), "STATE_EXPIRED", 410);
		await problem(
			await send(a, e, { "X-Nexgen-CSRF": token() }),
			"OPERATION_NOT_ALLOWED",
			403,
		);
		await problem(
			await send(a, e, { Origin: "https://invalid.example" }),
			"OPERATION_NOT_ALLOWED",
			403,
		);
		expect(opens).toBe(before);
	});
	it("rejects media type, malformed/duplicate JSON, oversized payload, bad profile and denied domain", async () => {
		const a = await bootstrap(),
			e = makeEvent(),
			before = opens;
		await problem(
			await send(a, e, { "Content-Type": "text/plain" }),
			"UNSUPPORTED_MEDIA_TYPE",
			415,
		);
		await problem(await send(a, "{", {}, true), "INVALID_EVENT", 400);
		await problem(
			await send(
				a,
				JSON.stringify(e).replace(
					'"type":"intent.default"',
					'"type":"intent.default","type":"intent.default"',
				),
				{},
				true,
			),
			"INVALID_EVENT",
			400,
		);
		await problem(
			await send(a, " ".repeat(32769), {}, true),
			"PAYLOAD_TOO_LARGE",
			413,
		);
		e.clientProfile = {
			...e.clientProfile,
			themeVersion: "9.9.9",
		} as unknown as typeof e.clientProfile;
		await problem(await send(a, e), "PROFILE_INCOMPATIBLE", 422);
		const denied = makeEvent();
		denied.payload.domainId = "other.example.com";
		await problem(await send(a, denied), "OPERATION_NOT_ALLOWED", 403);
		expect(opens).toBe(before);
	});
	it("reserves same view atomically across concurrent real requests", async () => {
		const a = await bootstrap(),
			e = makeEvent(),
			before = opens;
		const results = await Promise.all([
			send(a, e),
			send(a, { ...e, eventId: token() }),
		]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
		expect(opens - before).toBe(1);
		await Promise.all(results.map((r) => r.text()));
	});
	it("failure consumes view, safe problem only, explicit fresh request succeeds", async () => {
		const a = await bootstrap(),
			e = makeEvent(),
			before = opens;
		failNext = true;
		await problem(await send(a, e), "MANIFEST_FETCH_FAILED", 502);
		await problem(await send(a, e), "STATE_CONFLICT", 409);
		expect(opens - before).toBe(1);
		const ok = await send(a, makeEvent());
		expect(ok.status).toBe(200);
		await ok.text();
		expect(opens - before).toBe(2);
	});
	it("same view/event IDs are owner-scoped; bootstrap reuses valid owner", async () => {
		const a = await bootstrap(),
			b = await bootstrap(),
			e = makeEvent(),
			before = opens;
		const r = await send(a, e);
		expect(r.status).toBe(200);
		await r.text();
		const again = await fetch(`${url}/v0.1/session`, {
			method: "POST",
			headers: {
				Origin: origin,
				"Content-Type": "application/json",
				Cookie: a.cookie,
			},
			body: "{}",
		});
		expect((await again.json()).csrf).toBe(a.csrf);
		expect(again.headers.get("set-cookie")).toBe(null);
		await problem(await send(a, e), "STATE_CONFLICT", 409);
		const r2 = await send(b, e);
		expect(r2.status).toBe(200);
		await r2.text();
		expect(opens - before).toBe(2);
	});
});

const goldenProposal = () =>
	structuredClone(load("intent/fixtures/commerce.json").proposal);
const active = (out: {
	state: { stateRef: string; revision: string };
	presentationId: string;
	intentRevision: string;
}) => ({
	kind: "active",
	stateRef: out.state.stateRef,
	baseRevision: out.state.revision,
	presentationId: out.presentationId,
});
const submit = (
	out: {
		state: { stateRef: string; revision: string };
		presentationId: string;
		intentRevision: string;
	},
	proposal = goldenProposal(),
) => ({
	...makeEvent(),
	type: "intent.submit",
	binding: active(out),
	payload: { kind: "structured", proposal },
});
const update = (
	out: {
		state: { stateRef: string; revision: string };
		presentationId: string;
		intentRevision: string;
	},
	change: unknown,
) => ({
	...makeEvent(),
	type: "intent.update",
	binding: active(out),
	payload: { baseRevision: out.intentRevision, change },
});
async function success(r: Response) {
	expect(r.status).toBe(200);
	const out = await r.json();
	expect(checks.response(out)).toBe(true);
	return out;
}
describe("M1-04 structured list and revisioned edits via actual HTTP", () => {
	it("browse -> Golden search -> explicit sort update retains hard predicate, rejects stale and replay", async () => {
		const a = await bootstrap();
		const initial = await success(await send(a, makeEvent()));
		expect(initial.interaction.intents[1]).toMatchObject({
			intentId: "search",
			filterable: { price: ["eq", "lte", "gte"] },
			sortable: ["price", "stock"],
		});
		const e = submit(initial),
			searched = await success(await send(a, e));
		expect(searched.intent).toEqual(goldenProposal());
		expect(searched.state.stateRef).toBe(initial.state.stateRef);
		expect(searched.state.revision).not.toBe(initial.state.revision);
		expect(searched.controls.recordIds).toEqual(["record-001", "record-002"]);
		expect(
			Object.values(searched.surface.createSurface.dataModel.slots),
		).toContain("条件: 商品価格 lte 100000 JPY (一括)");
		const sort = update(searched, {
			op: "replace-preferred-sort",
			before: searched.intent.preferences.sort,
			after: [{ field: "price", direction: "desc" }],
		});
		const changed = await success(await send(a, sort));
		expect(changed.controls.recordIds).toEqual(["record-002", "record-001"]);
		expect(changed.intent.constraints).toEqual(searched.intent.constraints);
		expect(changed.intent.requirements).toEqual(searched.intent.requirements);
		expect(changed.intentRevision).not.toBe(searched.intentRevision);
		const count = opens;
		await problem(await send(a, e), "STATE_CONFLICT", 409);
		await problem(await send(a, sort), "STATE_CONFLICT", 409);
		await problem(
			await send(
				a,
				update(searched, {
					op: "remove",
					before: searched.intent.constraints[0],
				}),
			),
			"STATE_CONFLICT",
			409,
		);
		expect(opens).toBe(count);
	});
	it("consistent zero, exact condition add/remove, new search explicitly replaces conditions", async () => {
		const a = await bootstrap(),
			first = await success(await send(a, makeEvent()));
		const p = goldenProposal();
		p.constraints[0].value = 100;
		const zero = await success(await send(a, submit(first, p)));
		expect(zero.controls.recordIds).toEqual([]);
		expect(Object.values(zero.surface.createSurface.dataModel.slots)).toContain(
			"該当なし",
		);
		const removed = await success(
			await send(a, update(zero, { op: "remove", before: p.constraints[0] })),
		);
		expect(removed.intent.constraints).toEqual([]);
		expect(removed.controls.recordIds).toHaveLength(3);
		const added = await success(
			await send(
				a,
				update(removed, { op: "add", after: goldenProposal().constraints[0] }),
			),
		);
		expect(added.controls.recordIds).toHaveLength(2);
		const replacement = goldenProposal();
		replacement.constraints = [];
		const again = await success(await send(a, submit(added, replacement)));
		expect(again.controls.recordIds).toHaveLength(3);
	});
	it.each([
		"wrong-currency-basis",
		"wrong-field",
		"wrong-type",
		"contradiction",
	] as const)("rejects %s and invalidates reserved state", async (kind) => {
		const a = await bootstrap(),
			first = await success(await send(a, makeEvent()));
		const p = goldenProposal();
		if (kind === "wrong-currency-basis")
			p.constraints[0].semantic.basis = "per-month";
		if (kind === "wrong-field") p.constraints[0].field = "unknown";
		if (kind === "wrong-type") p.constraints[0].value = "100000";
		if (kind === "contradiction")
			p.constraints.push({
				...p.constraints[0],
				operator: "gte",
				value: 100001,
			});
		const e = submit(first, p);
		await problem(await send(a, e), "UNSUPPORTED_INTENT", 422);
		const count = opens;
		await problem(await send(a, submit(first)), "STATE_CONFLICT", 409);
		expect(opens).toBe(count);
	});
	it("owner isolation and concurrent active CAS; one fresh Manifest and query", async () => {
		const a = await bootstrap(),
			other = await bootstrap(),
			first = await success(await send(a, makeEvent()));
		const e = submit(first);
		const before = opens;
		await problem(await send(other, e), "STATE_EXPIRED", 410);
		expect(opens).toBe(before);
		const result = await Promise.all([
			send(a, e),
			send(a, { ...e, eventId: token() }),
		]);
		expect(result.map((r) => r.status).sort()).toEqual([200, 409]);
		expect(opens - before).toBe(1);
		await Promise.all(result.map((r) => r.text()));
	});
	it("default sort update becomes explicit while preserving empty filters; cap reason and unapplied preference", async () => {
		const a = await bootstrap(),
			first = await success(await send(a, makeEvent()));
		const changed = await success(
			await send(
				a,
				update(first, {
					op: "replace-required-sort",
					before: [],
					after: [{ field: "price", direction: "desc" }],
				}),
			),
		);
		expect(changed.controls.recordIds).toEqual([
			"record-003",
			"record-002",
			"record-001",
		]);
		expect(changed.intent.constraints).toEqual([]);
		const preferred = await success(
			await send(
				a,
				update(changed, {
					op: "replace-preferred-sort",
					before: [],
					after: [{ field: "price", direction: "asc" }],
				}),
			),
		);
		expect(
			Object.values(preferred.surface.createSurface.dataModel.slots),
		).toContain(
			"未適用の優先条件: 商品価格 asc (conflicts-with-required-sort)",
		);
		const capped = await success(
			await send(
				a,
				update(preferred, { op: "replace-max-items", before: null, after: 1 }),
			),
		);
		expect(capped.controls.recordIds).toEqual(["record-003"]);
		expect(
			Object.values(capped.surface.createSurface.dataModel.slots),
		).toContain("続き: あり（Domain応答） / 次ページ: 不可 / intent-cap");
	});
});

const nav = (
	out: Parameters<typeof active>[0],
	target: "detail" | "compare",
	recordIds: string[],
) => ({
	...makeEvent(),
	type: "resource.navigate",
	binding: active(out),
	payload: { target, intentId: target, recordIds },
});
describe("M1-04 selection actual HTTP", () => {
	it("rejects hidden IDs before opening, then fresh ordered GETs with sorted output", async () => {
		const a = await bootstrap(),
			first = await success(await send(a, makeEvent())),
			searched = await success(await send(a, submit(first)));
		const before = opens,
			reads = getIds.length;
		await problem(
			await send(a, nav(searched, "detail", ["record-003"])),
			"OPERATION_NOT_ALLOWED",
			403,
		);
		expect(opens).toBe(before);
		const e = nav(searched, "compare", ["record-002", "record-001"]);
		const out = await success(await send(a, e));
		expect(getIds.slice(reads)).toEqual(["record-002", "record-001"]);
		expect(lastSession.reads).toBe(2);
		expect(out.intent).toEqual({
			...searched.intent,
			goal: "compare",
			intentId: "compare",
			recordIds: ["record-002", "record-001"],
		});
		expect(out.controls.recordIds).toEqual(["record-001", "record-002"]);
		expect(out.controls.navigation).toEqual([]);
		expect(out.state.stateRef).toBe(searched.state.stateRef);
		expect(Object.values(out.surface.createSurface.dataModel.slots)).toContain(
			"選択範囲: record-002 / record-001 / 件数 2",
		);
		await problem(
			await send(a, nav(out, "detail", ["record-001"])),
			"OPERATION_NOT_ALLOWED",
			403,
		);
		await problem(await send(a, e), "STATE_CONFLICT", 409);
		expect(opens).toBe(before + 1);
	});
	it("one fresh detail GET, no other product", async () => {
		const a = await bootstrap(),
			first = await success(await send(a, makeEvent()));
		const out = await success(
			await send(a, nav(first, "detail", ["record-002"])),
		);
		expect(lastSession.reads).toBe(1);
		expect(out.controls.recordIds).toEqual(["record-002"]);
		expect(out.controls.navigation).toEqual([]);
		expect(Object.values(out.surface.createSurface.dataModel.slots)).toContain(
			"商品名: Laptop 15",
		);
		expect(
			Object.values(out.surface.createSurface.dataModel.slots),
		).not.toContain("商品名: Laptop 14");
	});
	it("fails fast when first fresh GET violates retained hard price predicate", async () => {
		const a = await bootstrap(),
			first = await success(await send(a, makeEvent())),
			searched = await success(await send(a, submit(first)));
		const before = getIds.length;
		corruptNextGet = true;
		const r = await send(
			a,
			nav(searched, "compare", ["record-001", "record-002"]),
		);
		expect(r.status).not.toBe(200);
		expect(await r.json()).not.toHaveProperty("surface");
		expect(getIds.slice(before)).toEqual(["record-001"]);
		expect(lastSession.reads).toBe(1);
	});
});
