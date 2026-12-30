// Local synthetic transport ONLY. Not imported by the public HTTP entrypoint.
import { request } from "node:http";
import { createHash } from "node:crypto";
import type { ValidateFunction } from "ajv";
import {
	type ManifestValidators,
	type ValidatedManifest,
	validateLocalManifest,
} from "../../../../packages/core/src/domain/manifest.ts";
import {
	DomainValidationError,
	type LocalRegistry,
	type ReadOperation,
	requireDomain,
} from "../../../../packages/core/src/domain/registry.ts";
import {
	type ResourceQuery,
	type ResourceGet,
	type QueryResult,
	type ResourceResult,
	validateQuery,
	validateGet,
	validateQueryResult,
	validateGetResult,
} from "../../../../packages/core/src/domain/resource.ts";

export interface ReadValidators extends ManifestValidators {
	query: ValidateFunction<ResourceQuery>;
	get: ValidateFunction<ResourceGet>;
	queryResult: ValidateFunction<QueryResult>;
	result: ValidateFunction<ResourceResult>;
}
const origin = "https://shop.example.com",
	manifestPath = "/.well-known/nexgen.json";
function assertLocal() {
	requireDomain(
		!process.env.NEXGEN_ENV || process.env.NEXGEN_ENV === "local",
		"DESTINATION_NOT_ALLOWED",
	);
}
// No hostname/URL supplied by Domain, caller or request. The numeric port is trusted
// harness configuration for its independently started process. No redirect or DNS.
function mockGet(
	port: number,
	path: string,
	deadline: number,
	manifest = false,
): Promise<Uint8Array> {
	assertLocal();
	const remaining = Math.min(2000, Math.floor(deadline - performance.now()));
	const prefix = manifest ? "MANIFEST" : "RESOURCE";
	requireDomain(remaining > 0, `${prefix}_TIMEOUT`);
	return new Promise((resolve, reject) => {
		const fail = (code: string) => reject(new DomainValidationError(code));
		const signal = AbortSignal.timeout(remaining);
		const req = request(
			{
				hostname: "127.0.0.1",
				port,
				path,
				method: "GET",
				agent: false,
				signal,
				headers: { Accept: "application/json" },
			},
			(res) => {
				const status = res.statusCode ?? 0;
				if (status >= 300 && status < 400) {
					res.destroy();
					return fail("DESTINATION_NOT_ALLOWED");
				}
				if (status !== 200) {
					res.destroy();
					return fail(
						!manifest && status === 404 && !path.includes("?")
							? "RESOURCE_NOT_FOUND"
							: !manifest && status === 409
								? "CONTEXT_CHANGED"
								: `${prefix}_FETCH_FAILED`,
					);
				}
				const media = res.headers["content-type"] ?? "",
					encoding = res.headers["content-encoding"];
				if (
					!/^application\/json(?:\s*;\s*charset=utf-8)?(?![\s\S])/i.test(
						media,
					) ||
					(encoding && encoding.toLowerCase() !== "identity")
				) {
					res.destroy();
					return fail(`${prefix}_FETCH_FAILED`);
				}
				let size = 0;
				const chunks: Buffer[] = [];
				res.on("data", (chunk: Buffer) => {
					size += chunk.length;
					if (size > 262144) {
						fail(`${prefix}_LIMIT_EXCEEDED`);
						res.destroy();
						req.destroy();
					} else chunks.push(chunk);
				});
				res.on("end", () => {
					if (size <= 262144) resolve(Buffer.concat(chunks, size));
				});
				res.on("error", () =>
					fail(signal.aborted ? `${prefix}_TIMEOUT` : `${prefix}_FETCH_FAILED`),
				);
			},
		);
		req.on("error", () =>
			fail(signal.aborted ? `${prefix}_TIMEOUT` : `${prefix}_FETCH_FAILED`),
		);
		req.end();
	});
}
/** Test participant binding: one Manifest + <=5 sequential reads, no retry and no remote transport. */
export class LocalMockReadSession {
	readonly #getRegistry: () => LocalRegistry;
	readonly #registry: LocalRegistry;
	readonly #port: number;
	readonly #v: ReadValidators;
	readonly #context: ValidatedManifest;
	readonly #deadline: number;
	readonly snapshotDigest: string;
	#reads = 0;
	#busy = false;
	#failed = false;
	private constructor(
		getRegistry: () => LocalRegistry,
		registry: LocalRegistry,
		port: number,
		v: ReadValidators,
		context: ValidatedManifest,
		deadline: number,
		digest: string,
	) {
		this.#getRegistry = getRegistry;
		this.#registry = registry;
		this.#port = port;
		this.#v = v;
		this.#context = context;
		this.#deadline = deadline;
		this.snapshotDigest = digest;
		Object.freeze(this);
	}
	static async open(
		getRegistry: () => LocalRegistry,
		domainId: string,
		port: number,
		v: ReadValidators,
		deadline = performance.now() + 15000,
	): Promise<LocalMockReadSession> {
		assertLocal();
		requireDomain(
			Number.isSafeInteger(port) && port > 0 && port <= 65535,
			"DESTINATION_NOT_ALLOWED",
		);
		requireDomain(
			Number.isFinite(deadline) &&
				deadline > performance.now() &&
				deadline <= performance.now() + 15000,
			"EXECUTION_BUDGET_EXCEEDED",
		);
		const registry = getRegistry();
		const e = registry.select(domainId);
		requireDomain(
			e.domainId === "shop.example.com" &&
				e.origin === origin &&
				e.manifestPath === manifestPath,
			"DESTINATION_NOT_ALLOWED",
		);
		const body = await mockGet(port, manifestPath, deadline, true);
		const checked = validateLocalManifest(body, registry, domainId, v);
		requireDomain(getRegistry() === registry, "CONTEXT_CHANGED");
		return new LocalMockReadSession(
			getRegistry,
			registry,
			port,
			v,
			checked,
			deadline,
			createHash("sha256").update(body).digest("hex"),
		);
	}
	/** Internal only: current immutable accepted Manifest; no caller-provided binding. */
	get context(): ValidatedManifest {
		this.checkCurrent();
		return this.#context;
	}
	checkCurrent() {
		assertLocal();
		requireDomain(
			!this.#failed && !this.#busy && this.#getRegistry() === this.#registry,
			"CONTEXT_CHANGED",
		);
		requireDomain(performance.now() < this.#deadline, "RESOURCE_TIMEOUT");
	}
	get reads() {
		return this.#reads;
	}
	private route(resourceId: string, op: ReadOperation): string {
		const e = this.#registry.select(this.#context.manifest.domainId);
		const r = e.allowedOperations.find(
			(x) => x.resourceId === resourceId && x.operation === op,
		);
		const expected =
			op === "resource.query" ? "/nexgen/products" : "/nexgen/products/{id}";
		requireDomain(
			resourceId === "products" && r?.path === expected,
			"DESTINATION_NOT_ALLOWED",
		);
		return expected;
	}
	private async read<T>(
		path: string,
		validate: (b: Uint8Array) => T,
	): Promise<T> {
		assertLocal();
		requireDomain(
			!this.#failed && !this.#busy && this.#reads < 5,
			"OPERATION_NOT_ALLOWED",
		);
		requireDomain(this.#getRegistry() === this.#registry, "CONTEXT_CHANGED");
		requireDomain(
			new TextEncoder().encode(origin + path).length <= 8192,
			"RESOURCE_LIMIT_EXCEEDED",
		);
		requireDomain(performance.now() < this.#deadline, "RESOURCE_TIMEOUT");
		this.#busy = true;
		this.#reads++;
		try {
			const b = await mockGet(this.#port, path, this.#deadline);
			requireDomain(this.#getRegistry() === this.#registry, "CONTEXT_CHANGED");
			requireDomain(!this.#failed, "OPERATION_NOT_ALLOWED");
			return validate(b);
		} catch (error) {
			this.#failed = true;
			throw error;
		} finally {
			this.#busy = false;
		}
	}
	async query(bytes: Uint8Array): Promise<QueryResult> {
		try {
			const q = validateQuery(bytes, this.#context, this.#v.query);
			const path =
				this.route(q.resourceId, "resource.query") +
				"?q=" +
				encodeURIComponent(
					JSON.stringify({
						filters: q.filters,
						sort: q.sort,
						pagination: q.pagination,
					}),
				);
			return await this.read(path, (b) =>
				validateQueryResult(b, this.#context, q, this.#v.queryResult),
			);
		} catch (error) {
			this.#failed = true;
			throw error;
		}
	}
	async get(bytes: Uint8Array): Promise<ResourceResult> {
		try {
			const g = validateGet(bytes, this.#context, this.#v.get);
			const path = this.route(g.resourceId, "resource.get").replace(
				"{id}",
				encodeURIComponent(g.id),
			);
			return await this.read(path, (b) =>
				validateGetResult(b, this.#context, g, this.#v.result),
			);
		} catch (error) {
			this.#failed = true;
			throw error;
		}
	}
}
