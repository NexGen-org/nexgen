import type { AnySchema, ValidateFunction } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parseBoundedIntegerJson } from "../bounded-integer-json.ts";

export type ReadOperation = "resource.query" | "resource.get";
export interface ReadRoute {
	readonly resourceId: string;
	readonly operation: ReadOperation;
	readonly method: "GET";
	readonly path: string;
}
export interface RegistryEntry {
	readonly domainId: string;
	readonly enabled: boolean;
	readonly origin: string;
	readonly manifestPath: string;
	readonly allowedOrigins: readonly string[];
	readonly transport: "https";
	readonly adapter: "rest";
	readonly accessScope: "public-read-only";
	readonly allowedOperations: readonly ReadRoute[];
}
export interface RegistryDocument {
	readonly registryVersion: "0.1.0";
	readonly revision: string;
	readonly environment: "local" | "staging";
	readonly domains: readonly RegistryEntry[];
}
export class DomainValidationError extends Error {
	readonly code: string;
	constructor(code: string) {
		super(code);
		this.code = code;
	}
}
export function requireDomain(
	condition: unknown,
	code: string,
): asserts condition {
	if (!condition) throw new DomainValidationError(code);
}
export function deepFreeze<T>(value: T): T {
	if (value && typeof value === "object") {
		for (const item of Object.values(value)) deepFreeze(item);
		Object.freeze(value);
	}
	return value;
}
export function unique<T>(values: readonly T[]): boolean {
	return new Set(values).size === values.length;
}
const dns =
	/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?(?![\s\S])/;
function canonicalDns(value: string): boolean {
	if (value.length > 253 || !dns.test(value)) return false;
	try {
		return new URL(`https://${value}`).hostname === value;
	} catch {
		return false;
	}
}
function canonicalPath(path: string, get: boolean): boolean {
	const parts = path.split("/");
	if (parts.shift() !== "" || !parts.length) return false;
	if (get && parts.pop() !== "{id}") return false;
	return parts.every(
		(p) => /^[A-Za-z0-9._~-]+(?![\s\S])/.test(p) && p !== "." && p !== "..",
	);
}
function validOrigin(e: RegistryEntry): boolean {
	try {
		const u = new URL(e.origin);
		return (
			u.protocol === "https:" &&
			u.origin === e.origin &&
			canonicalDns(u.hostname) &&
			e.allowedOrigins.length === 1 &&
			e.allowedOrigins[0] === e.origin
		);
	} catch {
		return false;
	}
}
/** Only compile trusted pinned schemas; no async schema resolution, coercion or mutation. */
export function contractValidator<T>(schema: AnySchema): ValidateFunction<T> {
	return new Ajv2020({
		strict: false,
		validateFormats: false,
		ownProperties: true,
	}).compile<T>(schema);
}
/** Validated Local config, not proof of DNS/egress safety. No transport authority yet. */
export class LocalRegistry {
	readonly revision: string;
	readonly #domains: ReadonlyMap<string, RegistryEntry>;
	private constructor(doc: RegistryDocument) {
		this.revision = doc.revision;
		this.#domains = new Map(
			doc.domains.map((e) => [e.domainId, deepFreeze(e)]),
		);
		Object.freeze(this);
	}
	static load(
		bytes: Uint8Array,
		validate: ValidateFunction<RegistryDocument>,
	): LocalRegistry {
		let doc: unknown;
		try {
			doc = parseBoundedIntegerJson(bytes);
		} catch {
			throw new DomainValidationError("REGISTRY_INVALID");
		}
		requireDomain(validate(doc), "REGISTRY_INVALID");
		requireDomain(
			doc.environment === "local" && unique(doc.domains.map((e) => e.domainId)),
			"REGISTRY_INVALID",
		);
		for (const e of doc.domains) {
			requireDomain(
				canonicalDns(e.domainId) &&
					validOrigin(e) &&
					canonicalPath(e.manifestPath, false),
				"REGISTRY_INVALID",
			);
			requireDomain(
				unique(
					e.allowedOperations.map((r) => `${r.resourceId}:${r.operation}`),
				),
				"REGISTRY_INVALID",
			);
			for (const r of e.allowedOperations)
				requireDomain(
					canonicalPath(r.path, r.operation === "resource.get"),
					"REGISTRY_INVALID",
				);
		}
		return new LocalRegistry(doc);
	}
	select(domainId: string): RegistryEntry {
		const e = this.#domains.get(domainId);
		requireDomain(e?.enabled, "DOMAIN_NOT_ALLOWED");
		return e;
	}
}
