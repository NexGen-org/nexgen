import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	type ManifestValidators,
	validateLocalManifest,
} from "../../packages/core/src/domain/manifest.ts";
import {
	contractValidator,
	LocalRegistry,
	type RegistryDocument,
} from "../../packages/core/src/domain/registry.ts";

import {
	type ResourceQuery,
	type ResourceGet,
	type ResourceResult,
	type QueryResult,
	validateQuery,
	validateGet,
	validateQueryResult,
	validateGetResult,
} from "../../packages/core/src/domain/resource.ts";

import { LocalMockReadSession } from "../../apps/engine-worker/src/local/mock-read-session.ts";

const base = ".contracts/specification/specification/v0.1/";
const load = (p: string) => JSON.parse(readFileSync(base + p, "utf8"));
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const registrySchema = contractValidator<RegistryDocument>(
	load("domain/schemas/registry.schema.json"),
);
const resourceSchema = load("resource/schemas/resource.schema.json");
const intentSchema = load("intent/schemas/intent.schema.json");
const validator: ManifestValidators = {
	manifest: contractValidator(load("domain/schemas/manifest.schema.json")),
	dataSchema: contractValidator({
		$defs: resourceSchema.$defs,
		$ref: "#/$defs/dataSchema",
	}),
	semantics: contractValidator({
		$defs: resourceSchema.$defs,
		$ref: "#/$defs/semantics",
	}),
	intent: contractValidator({
		$defs: intentSchema.$defs,
		$ref: "#/$defs/intentDefinition",
	}),
};
const registry = () => load("domain/fixtures/valid/registry.json");
const manifest = () => load("intent/fixtures/commerce.json").manifest;
const local = () => LocalRegistry.load(bytes(registry()), registrySchema);
const validate = (m: unknown) =>
	validateLocalManifest(bytes(m), local(), "shop.example.com", validator);
const registryCases = load("domain/fixtures/cases.json").cases.filter(
	(c: { target: string }) => c.target === "registry",
) as { name: string; document: unknown; expected: string }[];

describe("Local registry pinned contract", () => {
	for (const c of registryCases)
		it(c.name, () => {
			const run = () => LocalRegistry.load(bytes(c.document), registrySchema);
			if (c.expected === "accept") expect(run().revision).toBe("registry-001");
			else expect(run).toThrow("REGISTRY_INVALID");
		});
	it("rejects duplicate JSON keys and staging config", () => {
		const r = registry();
		r.environment = "staging";
		expect(() => LocalRegistry.load(bytes(r), registrySchema)).toThrow(
			"REGISTRY_INVALID",
		);
		const raw = JSON.stringify(registry()).replace(
			'"environment":"local"',
			'"environment":"local","environment":"local"',
		);
		expect(() =>
			LocalRegistry.load(new TextEncoder().encode(raw), registrySchema),
		).toThrow("REGISTRY_INVALID");
	});
	it.each([
		"unknown.example.com",
		"https://shop.example.com",
		"shop.example.com\n",
		"SHOP.example.com",
	])("denies unregistered identity %s", (id) =>
		expect(() => local().select(id)).toThrow("DOMAIN_NOT_ALLOWED"),
	);
	it("disabled domains cannot be selected; config is frozen", () => {
		const r = registry();
		r.domains[0].enabled = false;
		expect(() =>
			LocalRegistry.load(bytes(r), registrySchema).select("shop.example.com"),
		).toThrow("DOMAIN_NOT_ALLOWED");
		const entry = local().select("shop.example.com");
		expect(Object.isFrozen(entry.allowedOperations[0])).toBe(true);
	});
});

describe("Manifest payload validation and permissions (no I/O)", () => {
	it("accepts complete intent fixture, freezes snapshot, intersects permission", () => {
		const checked = validate(manifest());
		expect(checked.executableIntentIds).toEqual([
			"browse",
			"search",
			"detail",
			"compare",
		]);
		expect(checked.effectiveOperations).toEqual([
			{ resourceId: "products", operation: "resource.query" },
			{ resourceId: "products", operation: "resource.get" },
		]);
		expect(Object.isFrozen(checked.manifest.schemas.product.definition)).toBe(
			true,
		);
		const r = registry();
		r.domains[0].allowedOperations.pop();
		const narrowed = validateLocalManifest(
			bytes(manifest()),
			LocalRegistry.load(bytes(r), registrySchema),
			"shop.example.com",
			validator,
		);
		expect(narrowed.executableIntentIds).toEqual(["browse", "search"]);
	});
	it("rejects structural-only old manifest", () =>
		expect(() => validate(load("domain/fixtures/valid/manifest.json"))).toThrow(
			"INVALID_RESOURCE_DEFINITION",
		));
	it("rejects unavailable default even if Manifest declares capability", () => {
		const r = registry();
		r.domains[0].allowedOperations.shift();
		expect(() =>
			validateLocalManifest(
				bytes(manifest()),
				LocalRegistry.load(bytes(r), registrySchema),
				"shop.example.com",
				validator,
			),
		).toThrow("OPERATION_NOT_ALLOWED");
	});
	it.each([
		[
			"wrong domain",
			(m: ReturnType<typeof manifest>) => {
				m.domainId = "other.example.com";
			},
			"DOMAIN_ID_MISMATCH",
		],
		[
			"wrong version",
			(m: ReturnType<typeof manifest>) => {
				m.specVersion = "1.0.0";
			},
			"UNSUPPORTED_SPEC_VERSION",
		],
		[
			"unknown schema",
			(m: ReturnType<typeof manifest>) => {
				m.resources[0].schemaId = "constructor";
			},
			"MANIFEST_INVALID",
		],
		[
			"duplicate resource id",
			(m: ReturnType<typeof manifest>) => {
				m.resources.push({ ...m.resources[0], type: "other" });
			},
			"MANIFEST_INVALID",
		],
		[
			"duplicate intent id",
			(m: ReturnType<typeof manifest>) => {
				m.intents.push({
					...m.intents[0],
					definition: { ...m.intents[0].definition, label: "duplicate" },
				});
			},
			"MANIFEST_INVALID",
		],
		[
			"external reference",
			(m: ReturnType<typeof manifest>) => {
				m.schemas.product.definition.$ref = "https://invalid.example/schema";
			},
			"MANIFEST_REFERENCE_NOT_ALLOWED",
		],
		[
			"fractional or unsafe data definition",
			(m: ReturnType<typeof manifest>) => {
				m.schemas.product.definition.properties.price.minimum = 0.1;
			},
			"MANIFEST_INVALID",
		],
		[
			"inverted numeric range",
			(m: ReturnType<typeof manifest>) => {
				m.schemas.product.definition.properties.price.maximum = -1;
			},
			"INVALID_RESOURCE_DEFINITION",
		],
		[
			"enum too long",
			(m: ReturnType<typeof manifest>) => {
				m.schemas.product.definition.properties.name.maxLength = 1;
				m.schemas.product.definition.properties.name.enum = ["abc"];
			},
			"INVALID_RESOURCE_DEFINITION",
		],
		[
			"missing required field",
			(m: ReturnType<typeof manifest>) => {
				m.schemas.product.definition.required.push("missing");
			},
			"INVALID_RESOURCE_DEFINITION",
		],
		[
			"missing semantic field",
			(m: ReturnType<typeof manifest>) => {
				delete m.semantics.product.definition.fields.price;
			},
			"INVALID_RESOURCE_DEFINITION",
		],
		[
			"operator mismatch",
			(m: ReturnType<typeof manifest>) => {
				m.semantics.product.definition.query.filterable.price.push("contains");
			},
			"INVALID_RESOURCE_DEFINITION",
		],
		[
			"optional query field",
			(m: ReturnType<typeof manifest>) => {
				m.schemas.product.definition.required.pop();
			},
			"INVALID_RESOURCE_DEFINITION",
		],
		[
			"missing primary label",
			(m: ReturnType<typeof manifest>) => {
				delete m.semantics.product.definition.fields.name.role;
			},
			"INVALID_RESOURCE_DEFINITION",
		],
		[
			"browse filters",
			(m: ReturnType<typeof manifest>) => {
				m.intents[0].definition.allowedFilters.price = ["eq"];
			},
			"MANIFEST_INVALID",
		],
		[
			"unauthorized sort",
			(m: ReturnType<typeof manifest>) => {
				m.intents[0].definition.defaultSort = [
					{ field: "name", direction: "asc" },
				];
			},
			"MANIFEST_INVALID",
		],
		[
			"default not browse",
			(m: ReturnType<typeof manifest>) => {
				m.defaultIntent = "search";
			},
			"OPERATION_NOT_ALLOWED",
		],
	] as const)("rejects %s", (_name, mutate, error) => {
		const m = manifest();
		mutate(m);
		expect(() => validate(m)).toThrow(error);
	});
	it("rejects oversized input before validation", () =>
		expect(() =>
			validateLocalManifest(
				new Uint8Array(262145),
				local(),
				"shop.example.com",
				validator,
			),
		).toThrow("MANIFEST_LIMIT_EXCEEDED"));
});

const querySchema = contractValidator<ResourceQuery>({
	$defs: resourceSchema.$defs,
	$ref: "#/$defs/query",
});
const getSchema = contractValidator<ResourceGet>({
	$defs: resourceSchema.$defs,
	$ref: "#/$defs/get",
});
const resultSchema = contractValidator<ResourceResult>({
	$defs: resourceSchema.$defs,
	$ref: "#/$defs/result",
});
const queryResultSchema = contractValidator<QueryResult>({
	$defs: resourceSchema.$defs,
	$ref: "#/$defs/queryResult",
});
function resourceFixture(kind = "commerce") {
	const f = load(`resource/fixtures/${kind}.json`),
		i = load(`intent/fixtures/${kind}.json`).manifest;
	// Resource-layer fixtures predate complete Intent definitions. Compose the matching
	// accepted declarations for this harness only; keep official result bytes unchanged.
	expect(f.manifest.schemas).toEqual(i.schemas);
	expect(f.manifest.semantics).toEqual(i.semantics);
	const m = {
		...f.manifest,
		intents: i.intents,
		defaultIntent: i.defaultIntent,
	};
	const r = registry();
	r.domains[0].domainId = m.domainId;
	r.domains[0].origin = `https://${m.domainId}`;
	r.domains[0].allowedOrigins = [r.domains[0].origin];
	for (const op of r.domains[0].allowedOperations) {
		op.resourceId = m.resources[0].id;
		op.path = `/nexgen/${op.resourceId}${op.operation === "resource.get" ? "/{id}" : ""}`;
	}
	return {
		f,
		m: validateLocalManifest(
			bytes(m),
			LocalRegistry.load(bytes(r), registrySchema),
			m.domainId,
			validator,
		),
	};
}
describe("Resource query/get and independent result checks (offline)", () => {
	it.each(["commerce", "real-estate"])(
		"validates unmodified %s resource results",
		(kind) => {
			const { f, m } = resourceFixture(kind);
			const q = validateQuery(bytes(f.query), m, querySchema);
			const g = validateGet(bytes(f.get), m, getSchema);
			expect(
				validateQueryResult(bytes(f.queryResult), m, q, queryResultSchema),
			).toEqual(f.queryResult);
			expect(validateGetResult(bytes(f.result), m, g, resultSchema)).toEqual(
				f.result,
			);
		},
	);
	it.each([false, "100000", 100000.1, 9007199254740992])(
		"rejects an ill-typed price %s",
		(value) => {
			const { f, m } = resourceFixture();
			f.query.filters[0].value = value;
			expect(() => validateQuery(bytes(f.query), m, querySchema)).toThrow(
				"QUERY_INVALID",
			);
		},
	);
	it.each(["record-001\n", "../record-001", "a%2Fb", "日本語", "record/001"])(
		"rejects unsafe id %s",
		(id) => {
			const { f, m } = resourceFixture();
			f.get.id = id;
			expect(() => validateGet(bytes(f.get), m, getSchema)).toThrow(
				"QUERY_INVALID",
			);
		},
	);
	it("rejects repeated sort field even with different directions", () => {
		const { f, m } = resourceFixture();
		f.query.sort.push({ field: "price", direction: "desc" });
		expect(() => validateQuery(bytes(f.query), m, querySchema)).toThrow(
			"QUERY_INVALID",
		);
	});
	it("denies continuation before state binding", () => {
		const { f, m } = resourceFixture();
		f.query.pagination.offset = 1;
		f.query.pagination.collectionRevision = "collection-001";
		expect(() => validateQuery(bytes(f.query), m, querySchema)).toThrow(
			"CONTEXT_CHANGED",
		);
	});
	it("rejects unauthorized domain/resource", () => {
		const { f, m } = resourceFixture();
		f.query.domainId = "other.example.com";
		expect(() => validateQuery(bytes(f.query), m, querySchema)).toThrow(
			"OPERATION_NOT_ALLOWED",
		);
	});
	it.each([
		[
			"constraint violation",
			(r: QueryResult) => {
				r.items[0].data.price = 100001;
			},
		],
		[
			"strict scalar types",
			(r: QueryResult) => {
				r.items[0].data.price = false;
			},
		],
		[
			"unknown data",
			(r: QueryResult) => {
				r.items[0].data.secret = "bad";
			},
		],
		[
			"missing required",
			(r: QueryResult) => {
				delete r.items[0].data.stock;
			},
		],
		[
			"empty primary label",
			(r: QueryResult) => {
				r.items[0].data.name = "";
			},
		],
		[
			"wrong sort",
			(r: QueryResult) => {
				r.items.reverse();
			},
		],
		[
			"duplicate identity",
			(r: QueryResult) => {
				r.items[1].id = r.items[0].id;
			},
		],
		[
			"wrong header revision",
			(r: QueryResult) => {
				r.semanticRevision = "other";
			},
		],
		[
			"incorrect page",
			(r: QueryResult) => {
				r.page.limit = 1;
			},
		],
		[
			"short page with hasMore",
			(r: QueryResult) => {
				r.page.hasMore = true;
			},
		],
	] as const)("rejects result %s", (_name, mutate) => {
		const { f, m } = resourceFixture();
		const q = validateQuery(bytes(f.query), m, querySchema);
		mutate(f.queryResult);
		expect(() =>
			validateQueryResult(bytes(f.queryResult), m, q, queryResultSchema),
		).toThrow("RESOURCE_RESULT_INVALID");
	});
	it("zero results valid", () => {
		const { f, m } = resourceFixture();
		const q = validateQuery(bytes(f.query), m, querySchema);
		f.queryResult.items = [];
		expect(
			validateQueryResult(bytes(f.queryResult), m, q, queryResultSchema).items,
		).toEqual([]);
	});
	it("get identity cannot be replaced", () => {
		const { f, m } = resourceFixture();
		const g = validateGet(bytes(f.get), m, getSchema);
		f.result.id = "record-002";
		expect(() =>
			validateGetResult(bytes(f.result), m, g, resultSchema),
		).toThrow("RESOURCE_RESULT_INVALID");
	});
});

describe("independent HTTP mock and fail-closed Loopback mapping", () => {
	let child: ChildProcess;
	let port: number;
	const v = {
		...validator,
		query: querySchema,
		get: getSchema,
		queryResult: queryResultSchema,
		result: resultSchema,
	};
	const f = () => load("resource/fixtures/commerce.json");
	beforeAll(async () => {
		child = spawn(
			process.execPath,
			["--experimental-strip-types", "tests/examples/commerce-mock.ts"],
			{ stdio: ["ignore", "pipe", "pipe"] },
		);
		port = await new Promise<number>((resolve, reject) => {
			let output = "",
				err = "";
			child.stderr?.on("data", (c) => {
				err += String(c);
			});
			child.once("error", reject);
			child.once("exit", () => reject(new Error(`Mock exited: ${err}`)));
			child.stdout?.on("data", (c) => {
				output += String(c);
				if (output.includes("\n")) {
					const candidate = Number(output.trim());
					if (
						Number.isSafeInteger(candidate) &&
						candidate > 0 &&
						candidate <= 65535
					)
						resolve(candidate);
					else reject(new Error("Invalid mock port"));
				}
			});
		});
	}, 10000);
	afterAll(async () => {
		if (child && child.exitCode === null) {
			await new Promise<void>((resolve) => {
				child.once("exit", () => resolve());
				child.kill();
			});
		}
	});
	const open = () => {
		const r = local();
		return LocalMockReadSession.open(() => r, "shop.example.com", port, v);
	};
	it("real GET with compact q and independently filtered/sorted results; subsequent detail", async () => {
		const session = await open();
		expect(session.snapshotDigest).toMatch(/^[a-f0-9]{64}$/);
		const data = f();
		const list = await session.query(bytes(data.query));
		expect(list.items).toEqual(data.queryResult.items);
		expect(list.page).toEqual(data.queryResult.page);
		const detail = await session.get(bytes(data.get));
		expect(detail.data).toEqual(data.result.data);
		expect(detail.revision).toBe(data.result.revision);
		expect(session.reads).toBe(2);
	});
	it("actual zero results succeeds, all dataset records and sort tie breaker preserved", async () => {
		const session = await open();
		const q = f().query;
		q.filters = [];
		q.sort = [];
		const all = await session.query(bytes(q));
		expect(all.items.map((x) => x.id)).toEqual([
			"record-001",
			"record-002",
			"record-003",
		]);
		q.filters = [{ field: "price", operator: "lte", value: 1 }];
		expect((await session.query(bytes(q))).items).toEqual([]);
	});
	it("independent domain checks compact q, scalar types, and page continuity", async () => {
		const path = `http://127.0.0.1:${port}/nexgen/products`;
		const q = {
			filters: [],
			sort: [{ field: "price", direction: "asc" }],
			pagination: {
				limit: 1,
				offset: 0,
				collectionRevision: undefined as string | undefined,
			},
		};
		const send = () =>
			fetch(`${path}?q=${encodeURIComponent(JSON.stringify(q))}`, {
				redirect: "manual",
			});
		const first = await send();
		expect(first.status).toBe(200);
		const a = await first.json();
		expect(a.items[0].id).toBe("record-001");
		expect(a.page.hasMore).toBe(true);
		q.pagination.offset = 1;
		q.pagination.collectionRevision = a.collectionRevision;
		const second = await send();
		expect(second.status).toBe(200);
		const b = await second.json();
		expect(b.items[0].id).toBe("record-002");
		q.pagination.offset = 2;
		const third = await send();
		expect(third.status).toBe(200);
		expect((await third.json()).items[0].id).toBe("record-003");
		q.pagination.collectionRevision = "stale";
		expect((await send()).status).toBe(409);
		const bad = {
			filters: [{ field: "price", operator: "lte", value: false }],
			sort: [],
			pagination: { limit: 20, offset: 0 },
		};
		expect(
			(await fetch(`${path}?q=${encodeURIComponent(JSON.stringify(bad))}`))
				.status,
		).toBe(400);
		expect((await fetch(`${path}?q=%7B%7D&q=%7B%7D`)).status).toBe(400);
		expect((await fetch(path, { method: "POST" })).status).toBe(405);
	});
	it("invalid IDs and typed predicates are rejected before any Resource HTTP", async () => {
		const a = await open();
		const g = f().get;
		g.id = "record-001\n";
		await expect(a.get(bytes(g))).rejects.toThrow("QUERY_INVALID");
		expect(a.reads).toBe(0);
		const b = await open();
		const q = f().query;
		q.filters[0].value = false;
		await expect(b.query(bytes(q))).rejects.toThrow("QUERY_INVALID");
		expect(b.reads).toBe(0);
	});
	it("404 get is explicit and fail-fast; no hidden retry", async () => {
		const s = await open();
		const g = f().get;
		g.id = "missing";
		await expect(s.get(bytes(g))).rejects.toThrow("RESOURCE_NOT_FOUND");
		expect(s.reads).toBe(1);
		await expect(s.get(bytes(f().get))).rejects.toThrow(
			"OPERATION_NOT_ALLOWED",
		);
		expect(s.reads).toBe(1);
	});
	it("read budget and changed registry block before HTTP", async () => {
		const s = await open();
		for (let i = 0; i < 5; i++) await s.get(bytes(f().get));
		await expect(s.get(bytes(f().get))).rejects.toThrow(
			"OPERATION_NOT_ALLOWED",
		);
		expect(s.reads).toBe(5);
		let r = local();
		const other = await LocalMockReadSession.open(
			() => r,
			"shop.example.com",
			port,
			v,
		);
		r = local();
		await expect(other.get(bytes(f().get))).rejects.toThrow("CONTEXT_CHANGED");
		expect(other.reads).toBe(0);
	});
	it("unregistered or nonmock origin cannot be fetched", async () => {
		let r = local();
		await expect(
			LocalMockReadSession.open(() => r, "unknown.example.com", port, v),
		).rejects.toThrow("DOMAIN_NOT_ALLOWED");
		const config = registry();
		config.domains[0].origin = "https://other.example.com";
		config.domains[0].allowedOrigins = [config.domains[0].origin];
		r = LocalRegistry.load(bytes(config), registrySchema);
		await expect(
			LocalMockReadSession.open(() => r, "shop.example.com", port, v),
		).rejects.toThrow("DESTINATION_NOT_ALLOWED");
	});
});

describe("HTTP fault injection (no external I/O)", () => {
	const v = {
		...validator,
		query: querySchema,
		get: getSchema,
		queryResult: queryResultSchema,
		result: resultSchema,
	};
	it.each([
		["redirect", 302, "application/json", "{}", "DESTINATION_NOT_ALLOWED"],
		["bad media", 200, "text/html", "{}", "MANIFEST_FETCH_FAILED"],
		[
			"oversize",
			200,
			"application/json",
			" ".repeat(262145),
			"MANIFEST_LIMIT_EXCEEDED",
		],
		["invalid Manifest", 200, "application/json", "{}", "MANIFEST_INVALID"],
	] as const)(
		"rejects %s without follow-up I/O",
		async (_name, status, type, body, code) => {
			const calls: string[] = [];
			const server = createServer((req, res) => {
				calls.push(req.url ?? "");
				res.writeHead(status, {
					"Content-Type": type,
					Location: "https://invalid.example/",
				});
				res.end(body);
			});
			await new Promise<void>((resolve, reject) => {
				server.once("error", reject);
				server.listen(0, "127.0.0.1", resolve);
			});
			try {
				const address = server.address();
				if (!address || typeof address === "string")
					throw new Error("No test socket");
				const r = local();
				await expect(
					LocalMockReadSession.open(
						() => r,
						"shop.example.com",
						address.port,
						v,
					),
				).rejects.toThrow(code);
				expect(calls).toEqual(["/.well-known/nexgen.json"]);
			} finally {
				await new Promise<void>((resolve) => server.close(() => resolve()));
			}
		},
	);
});
