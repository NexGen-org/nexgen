import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	compileBrowseContracts,
	compileSurfaceChecks,
} from "../../apps/engine-worker/src/local/browse-contracts.ts";
import { validateBrowseSurface } from "../../apps/engine-worker/src/local/browse-surface.ts";
import { runDefaultBrowse } from "../../apps/engine-worker/src/local/default-browse-session.ts";
import {
	LocalMockReadSession,
	type ReadValidators,
} from "../../apps/engine-worker/src/local/mock-read-session.ts";
import { safePreviewSurface } from "../../apps/web-client/src/renderer/preview-surface.ts";
import {
	applyIntentUpdate,
	bytes,
	compileDefault,
	resolveDefault,
	resolveExplicit,
	typedEqual,
	validateDefaultPlan,
	validateDefaultResult,
	validatePresentation,
} from "../../packages/core/src/browse/default-browse.ts";
import {
	contractValidator,
	LocalRegistry,
	type RegistryDocument,
} from "../../packages/core/src/domain/registry.ts";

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
const v = compileBrowseContracts(load, base);
const wire = compileSurfaceChecks(load, (p) =>
	JSON.parse(readFileSync(`.contracts/a2ui/${p}`, "utf8")),
);
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
let child: ChildProcess, port: number;
let seq = 0;
const open = () =>
	LocalMockReadSession.open(() => registry, "shop.example.com", port, base);
beforeAll(async () => {
	child = spawn(
		process.execPath,
		["--experimental-strip-types", "tests/examples/commerce-mock.ts"],
		{ stdio: ["ignore", "pipe", "pipe"] },
	);
	port = await new Promise<number>((resolve, reject) => {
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
}, 10000);
afterAll(async () => {
	if (child && child.exitCode === null)
		await new Promise<void>((resolve) => {
			child.once("exit", () => resolve());
			child.kill();
		});
});
const live = async () => {
	const session = await open();
	const out = await runDefaultBrowse(session, v, wire, () => `test-${++seq}`);
	expect(session.reads).toBe(1);
	return out;
};
describe("M1-03 default browse from real HTTP through validated A2UI", () => {
	it("uses declared default, live records, full scope and upstream narrowed wire", async () => {
		const r = await live();
		expect(r.intent.source).toBe("default");
		expect(r.plan.intentDigest).toBe(hash(bytes(r.intent)));
		expect(r.intent.context.snapshotDigest).toMatch(/^[a-f0-9]{64}$/);
		expect(r.plan.operations[0].request).toEqual({
			domainId: "shop.example.com",
			resourceId: "products",
			filters: [],
			sort: [],
			pagination: { limit: 20, offset: 0 },
		});
		expect(r.result.records.map((x) => x.id)).toEqual([
			"record-001",
			"record-002",
			"record-003",
		]);
		expect(r.presentation.dataModel.records).toEqual(r.result.records);
		const text = Object.values(r.surface.createSurface.dataModel.slots);
		expect(text).toContain("商品名: Workstation");
		expect(text).toContain("商品価格: 89800 JPY (一括)");
		expect(text).toContain("取得範囲: offset 0 / 件数 3 / limit 20");
		expect(wire.wire(r.surface)).toBe(true);
		expect(wire.narrow(r.surface)).toBe(true);
		expect(safePreviewSurface(r.surface)).toBe(true);
	});
	it.each([
		"filter",
		"sort",
		"limit",
		"offset",
		"domain",
		"second-operation",
		"get",
	] as const)(
		"rejects altered candidate %s before resource I/O",
		async (kind) => {
			const s = await open(),
				m = s.context,
				i = resolveDefault(m, s.snapshotDigest, "intent-1", "policy-1", v);
			const c = compileDefault(i, m),
				q = c.operations[0].request;
			switch (kind) {
				case "filter":
					q.filters.push({ field: "price", operator: "lte", value: 100000 });
					break;
				case "sort":
					q.sort.push({ field: "price", direction: "asc" });
					break;
				case "limit":
					q.pagination.limit = 1;
					break;
				case "offset":
					q.pagination.offset = 1;
					break;
				case "domain":
					q.domainId = "other.example.com";
					break;
				case "second-operation":
					(c.operations as unknown[]).push(structuredClone(c.operations[0]));
					break;
				case "get":
					Object.assign(c.operations[0], {
						type: "resource.get",
						request: {
							domainId: i.domainId,
							resourceId: i.resourceId,
							id: "record-001",
						},
					});
					break;
			}
			expect(() =>
				validateDefaultPlan(
					bytes(c),
					i,
					m,
					s.snapshotDigest,
					"policy-1",
					{ executionId: "e1", planId: "p1", budgetId: "b1" },
					hash,
					v,
				),
			).toThrow();
			expect(s.reads).toBe(0);
		},
	);
	it("rejects wrong intent binding before I/O", async () => {
		const s = await open(),
			m = s.context,
			i = structuredClone(
				resolveDefault(m, s.snapshotDigest, "intent-1", "policy-1", v),
			);
		i.context.snapshotDigest = "0".repeat(64);
		expect(() =>
			validateDefaultPlan(
				bytes(compileDefault(i, m)),
				i,
				m,
				s.snapshotDigest,
				"policy-1",
				{ executionId: "e1", planId: "p1", budgetId: "b1" },
				hash,
				v,
			),
		).toThrow("CONTEXT_CHANGED");
		expect(s.reads).toBe(0);
	});
	it("rejects result envelope mismatch and wrong field types", async () => {
		const s = await open(),
			m = s.context,
			i = resolveDefault(m, s.snapshotDigest, "intent-1", "policy-1", v),
			p = validateDefaultPlan(
				bytes(compileDefault(i, m)),
				i,
				m,
				s.snapshotDigest,
				"policy-1",
				{ executionId: "e1", planId: "p1", budgetId: "b1" },
				hash,
				v,
			);
		const result = structuredClone(
			await s.query(bytes(p.operations[0].request)),
		);
		const envelope = {
			executionId: p.executionId,
			planId: p.planId,
			results: [
				{ operationId: "wrong", type: "resource.query", response: result },
			],
		};
		expect(() =>
			validateDefaultResult(
				envelope,
				p,
				i,
				m,
				s.snapshotDigest,
				"policy-1",
				hash,
				v,
			),
		).toThrow("RESOURCE_RESULT_INVALID");
		envelope.results[0].operationId = p.operations[0].id;
		result.items[0].data.price = true;
		expect(() =>
			validateDefaultResult(
				envelope,
				p,
				i,
				m,
				s.snapshotDigest,
				"policy-1",
				hash,
				v,
			),
		).toThrow("RESOURCE_RESULT_INVALID");
	});
	it("empty first page is valid; a full partial page is explicitly rejected until continuation exists", async () => {
		const s = await open(),
			m = s.context,
			i = resolveDefault(m, s.snapshotDigest, "intent-1", "policy-1", v);
		const p = validateDefaultPlan(
			bytes(compileDefault(i, m)),
			i,
			m,
			s.snapshotDigest,
			"policy-1",
			{ executionId: "e1", planId: "p1", budgetId: "b1" },
			hash,
			v,
		);
		const original = await s.query(bytes(p.operations[0].request));
		const empty = structuredClone(original);
		empty.items = [];
		const envelope = {
			executionId: p.executionId,
			planId: p.planId,
			results: [
				{
					operationId: p.operations[0].id,
					type: "resource.query",
					response: empty,
				},
			],
		};
		const check = () =>
			validateDefaultResult(
				envelope,
				p,
				i,
				m,
				s.snapshotDigest,
				"policy-1",
				hash,
				v,
			);
		expect(check().records).toEqual([]);
		const full = structuredClone(original);
		full.items = Array.from({ length: 20 }, (_, index) => ({
			...structuredClone(original.items[0]),
			id: `record-${String(index + 1).padStart(3, "0")}`,
		}));
		full.page.hasMore = true;
		envelope.results[0].response = full;
		expect(check).toThrow("CONTINUATION_NOT_IMPLEMENTED");
	});

	it("rejects altered display slots, order and orphan components", async () => {
		const r = await live(),
			id = r.surface.createSurface.surfaceId;
		const a = structuredClone(r.surface);
		a.createSurface.dataModel.slots.s001 = "wrong";
		expect(() => validateBrowseSurface(a, r.presentation, id, wire)).toThrow(
			"PRESENTATION_SEMANTIC_MISMATCH",
		);
		const b = structuredClone(r.surface),
			root = b.createSurface.components[0];
		if (root.component === "Column") root.children.reverse();
		expect(() => validateBrowseSurface(b, r.presentation, id, wire)).toThrow(
			"PRESENTATION_SEMANTIC_MISMATCH",
		);
		const c = structuredClone(r.surface);
		c.createSurface.components.push({
			id: "orphan",
			component: "Text",
			text: { "@path": "/slots/s001" },
		});
		expect(() => validateBrowseSurface(c, r.presentation, id, wire)).toThrow();
		expect(safePreviewSurface(c)).toBe(false);
	});
	it("rejects altered presentation data and typed mismatch", async () => {
		const session = await open(),
			r = await runDefaultBrowse(session, v, wire, () => `test-${++seq}`),
			p = structuredClone(r.presentation);
		p.dataModel.records[0].data.price = true;
		expect(() =>
			validatePresentation(
				p,
				r.result,
				r.plan,
				r.intent,
				session.context,
				{ presentationId: p.ir.id, dataId: p.dataModel.id },
				v,
			),
		).toThrow("PRESENTATION_SEMANTIC_MISMATCH");
		expect(typedEqual(0, false)).toBe(false);
		expect(typedEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
	});
});

describe("M1-04 explicit Resolver and independent Plan/Result checks", () => {
	it("rejects a weakened or dropped hard predicate before read, preserves exact storage semantics", async () => {
		const s = await open(),
			m = s.context;
		const proposal = load("intent/fixtures/commerce.json").proposal;
		const i = resolveExplicit(
			proposal,
			m,
			s.snapshotDigest,
			"intent-1",
			"local-browse-read-001",
			v,
		);
		expect(i.source).toBe("explicit");
		for (const kind of ["drop", "weaken", "sort", "max"]) {
			const c = compileDefault(i, m),
				q = c.operations[0].request;
			if (kind === "drop") q.filters = [];
			if (kind === "weaken") q.filters[0].value = 120000;
			if (kind === "sort") q.sort = [];
			if (kind === "max") q.pagination.limit = 1;
			expect(() =>
				validateDefaultPlan(
					bytes(c),
					i,
					m,
					s.snapshotDigest,
					"local-browse-read-001",
					{ executionId: "e1", planId: "p1", budgetId: "b1" },
					hash,
					v,
				),
			).toThrow();
		}
		expect(s.reads).toBe(0);
		const changed = applyIntentUpdate(i, {
			baseRevision: i.revision,
			change: {
				op: "replace-preferred-sort",
				before: i.preferences.sort,
				after: [{ field: "price", direction: "desc" }],
			},
		});
		expect(changed.constraints).toEqual(i.constraints);
		expect(changed.requirements).toEqual(i.requirements);
		const result = await runDefaultBrowse(
			s,
			v,
			wire,
			() => `test-${++seq}`,
			changed,
			i,
		);
		expect(result.result.records.map((x) => x.id)).toEqual([
			"record-002",
			"record-001",
		]);
		expect(result.intent.source).toBe("explicit");
		const corrupted = structuredClone(result.result.records[0]);
		corrupted.data.price = 120000;
		const { id, revision, data, ...header } = corrupted;
		expect(() =>
			validateDefaultResult(
				{
					executionId: result.plan.executionId,
					planId: result.plan.planId,
					results: [
						{
							operationId: result.plan.operations[0].id,
							type: "resource.query",
							response: {
								...header,
								collectionRevision: result.result.scope.collectionRevision,
								items: [{ id, revision, data }],
								page: { limit: 20, offset: 0, hasMore: false },
							},
						},
					],
				},
				result.plan,
				result.intent,
				m,
				s.snapshotDigest,
				"local-browse-read-001",
				hash,
				v,
			),
		).toThrow();
	});
});

it("normalizes AND filter order without coercion and rejects stale update Context before query", async () => {
	const s = await open(),
		m = s.context;
	const p = load("intent/fixtures/commerce.json").proposal;
	p.constraints.push({
		field: "stock",
		operator: "gte",
		value: 5,
		semantic: { kind: "quantity", unit: "item", scale: 0 },
	});
	const i = resolveExplicit(
		p,
		m,
		s.snapshotDigest,
		"intent-1",
		"local-browse-read-001",
		v,
	);
	const candidate = compileDefault(i, m);
	candidate.operations[0].request.filters.reverse();
	expect(() =>
		validateDefaultPlan(
			bytes(candidate),
			i,
			m,
			s.snapshotDigest,
			"local-browse-read-001",
			{ executionId: "e1", planId: "p1", budgetId: "b1" },
			hash,
			v,
		),
	).not.toThrow();
	const stale = {
		...i,
		context: { ...i.context, snapshotDigest: "0".repeat(64) },
	};
	await expect(
		runDefaultBrowse(s, v, wire, () => `test-${++seq}`, p, stale),
	).rejects.toThrow("CONTEXT_CHANGED");
	expect(s.reads).toBe(0);
});
