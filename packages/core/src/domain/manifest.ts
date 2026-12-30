import type { ValidateFunction } from "ajv";
import { parseBoundedIntegerJson } from "../bounded-integer-json.ts";
import {
	deepFreeze,
	DomainValidationError,
	type LocalRegistry,
	type ReadOperation,
	requireDomain,
	unique,
} from "./registry.ts";

type Scalar = string | number | boolean;
export interface FieldSchema {
	type: "string" | "integer" | "boolean";
	maxLength?: number;
	minimum?: number;
	maximum?: number;
	enum?: Scalar[];
}
export interface DataSchema {
	type: "object";
	properties: Record<string, FieldSchema>;
	required: string[];
	additionalProperties: false;
}
type Kind = "text" | "category" | "boolean" | "money" | "quantity";
export interface Semantics {
	fields: Record<string, { kind: Kind; role?: "primary-label"; label: string }>;
	query: { filterable: Record<string, string[]>; sortable: string[] };
}
interface Resource {
	id: string;
	type: string;
	schemaId: string;
	semanticsId: string;
	capabilities: ReadOperation[];
}
export interface IntentDefinition {
	goal: "browse" | "search" | "detail" | "compare";
	label: string;
	allowedFilters: Record<string, string[]>;
	allowedSort: string[];
	defaultSort?: { field: string; direction: "asc" | "desc" }[];
	defaultLimit?: number;
}
interface Intent {
	id: string;
	resourceId: string;
	operation: ReadOperation;
	definition: unknown;
}
export interface Manifest {
	specVersion: "0.1.0";
	domainId: string;
	revision: string;
	defaultIntent: string;
	resources: Resource[];
	schemas: Record<string, { version: string; definition: unknown }>;
	semantics: Record<string, { revision: string; definition: unknown }>;
	capabilities: ReadOperation[];
	intents: Intent[];
	policy: {
		visibility: "public";
		reuse: { allowed: boolean; maxAgeSeconds?: number };
	};
}
export interface ManifestValidators {
	manifest: ValidateFunction<Manifest>;
	dataSchema: ValidateFunction<DataSchema>;
	semantics: ValidateFunction<Semantics>;
	intent: ValidateFunction<IntentDefinition>;
}
const code = "MANIFEST_INVALID";
const invalidDefinition = "INVALID_RESOURCE_DEFINITION";
const forbidden = new Set([
	"$ref",
	"$dynamicRef",
	"$recursiveRef",
	"$id",
	"$schema",
	"$anchor",
	"$dynamicAnchor",
	"$recursiveAnchor",
]);
function rejectRefs(value: unknown): void {
	if (!value || typeof value !== "object") return;
	for (const [key, child] of Object.entries(value)) {
		requireDomain(!forbidden.has(key), "MANIFEST_REFERENCE_NOT_ALLOWED");
		rejectRefs(child);
	}
}
function own<T>(map: Record<string, T>, key: string): T | undefined {
	return Object.hasOwn(map, key) ? map[key] : undefined;
}
const operators: Record<Kind, readonly string[]> = {
	text: ["eq", "contains", "in"],
	category: ["eq", "in"],
	boolean: ["eq", "in"],
	money: ["eq", "gt", "gte", "lt", "lte", "in"],
	quantity: ["eq", "gt", "gte", "lt", "lte", "in"],
};
function validDataDefinition(s: DataSchema): void {
	for (const key of s.required)
		requireDomain(Object.hasOwn(s.properties, key), invalidDefinition);
	for (const f of Object.values(s.properties)) {
		if (f.type === "integer")
			requireDomain(
				(f.minimum ?? Number.MIN_SAFE_INTEGER) <=
					(f.maximum ?? Number.MAX_SAFE_INTEGER),
				invalidDefinition,
			);
		for (const value of f.enum ?? []) {
			if (f.type === "string")
				requireDomain(
					typeof value === "string" && [...value].length <= (f.maxLength ?? 0),
					invalidDefinition,
				);
			if (f.type === "integer")
				requireDomain(
					typeof value === "number" &&
						Number.isSafeInteger(value) &&
						value >= (f.minimum ?? Number.MIN_SAFE_INTEGER) &&
						value <= (f.maximum ?? Number.MAX_SAFE_INTEGER),
					invalidDefinition,
				);
		}
	}
}
function compatibleFields(s: DataSchema, sem: Semantics): void {
	const keys = Object.keys(s.properties);
	requireDomain(
		keys.length === Object.keys(sem.fields).length,
		invalidDefinition,
	);
	let primary = 0;
	for (const k of keys) {
		const f = s.properties[k];
		const m = own(sem.fields, k);
		requireDomain(m, invalidDefinition);
		const expected =
			m.kind === "text" || m.kind === "category"
				? "string"
				: m.kind === "boolean"
					? "boolean"
					: "integer";
		requireDomain(
			f.type === expected && (m.kind !== "category" || f.enum?.length),
			invalidDefinition,
		);
		if (m.role === "primary-label") {
			requireDomain(
				m.kind === "text" && s.required.includes(k),
				invalidDefinition,
			);
			primary++;
		}
	}
	requireDomain(primary === 1, invalidDefinition);
	for (const [k, ops] of Object.entries(sem.query.filterable)) {
		const m = own(sem.fields, k);
		requireDomain(
			m &&
				s.required.includes(k) &&
				ops.every((op) => operators[m.kind].includes(op)),
			invalidDefinition,
		);
	}
	for (const k of sem.query.sortable) {
		const m = own(sem.fields, k);
		requireDomain(
			m && m.kind !== "boolean" && s.required.includes(k),
			invalidDefinition,
		);
	}
}
function compatibleIntent(
	d: IntentDefinition,
	r: Resource,
	operation: ReadOperation,
	sem: Semantics,
): void {
	const query = d.goal === "browse" || d.goal === "search";
	requireDomain(
		operation === (query ? "resource.query" : "resource.get") &&
			r.capabilities.includes(operation),
		code,
	);
	requireDomain(
		d.goal !== "browse" || Object.keys(d.allowedFilters).length === 0,
		code,
	);
	for (const [k, ops] of Object.entries(d.allowedFilters))
		requireDomain(
			ops.every((op) => own(sem.query.filterable, k)?.includes(op)),
			code,
		);
	requireDomain(
		d.allowedSort.every((k) => sem.query.sortable.includes(k)),
		code,
	);
	const sort = d.defaultSort ?? [];
	requireDomain(
		unique(sort.map((x) => x.field)) &&
			sort.every((x) => d.allowedSort.includes(x.field)),
		code,
	);
}
export interface ValidatedManifest {
	readonly manifest: Manifest;
	readonly registryRevision: string;
	readonly effectiveOperations: readonly {
		resourceId: string;
		operation: ReadOperation;
	}[];
	readonly executableIntentIds: readonly string[];
}
/** Validation only. No I/O, no digest-bound execution context, no Planner projection. */
export function validateLocalManifest(
	bytes: Uint8Array,
	registry: LocalRegistry,
	domainId: string,
	v: ManifestValidators,
): ValidatedManifest {
	const e = registry.select(domainId);
	const started = performance.now();
	let value: unknown;
	try {
		value = parseBoundedIntegerJson(bytes);
	} catch (error) {
		throw new DomainValidationError(
			error instanceof RangeError && /^JSON /.test(error.message)
				? "MANIFEST_LIMIT_EXCEEDED"
				: code,
		);
	}
	rejectRefs(value);
	if (value && typeof value === "object" && Object.hasOwn(value, "specVersion"))
		requireDomain(
			(value as { specVersion: unknown }).specVersion === "0.1.0",
			"UNSUPPORTED_SPEC_VERSION",
		);
	requireDomain(v.manifest(value), code);
	requireDomain(value.domainId === domainId, "DOMAIN_ID_MISMATCH");
	requireDomain(
		unique(value.resources.map((r) => r.id)) &&
			unique(value.intents.map((i) => i.id)),
		code,
	);
	const schemas = new Map<string, DataSchema>();
	const semantics = new Map<string, Semantics>();
	for (const [id, entry] of Object.entries(value.schemas)) {
		requireDomain(v.dataSchema(entry.definition), invalidDefinition);
		validDataDefinition(entry.definition);
		schemas.set(id, entry.definition);
	}
	for (const [id, entry] of Object.entries(value.semantics)) {
		requireDomain(v.semantics(entry.definition), invalidDefinition);
		semantics.set(id, entry.definition);
	}
	const resources = new Map(value.resources.map((r) => [r.id, r]));
	const effectiveOperations: {
		resourceId: string;
		operation: ReadOperation;
	}[] = [];
	for (const r of value.resources) {
		const s = schemas.get(r.schemaId),
			sem = semantics.get(r.semanticsId);
		requireDomain(
			s && sem && r.capabilities.every((op) => value.capabilities.includes(op)),
			code,
		);
		compatibleFields(s, sem);
		for (const op of r.capabilities)
			if (
				e.allowedOperations.some(
					(x) => x.resourceId === r.id && x.operation === op,
				)
			)
				effectiveOperations.push({ resourceId: r.id, operation: op });
	}
	const executableIntentIds: string[] = [];
	for (const i of value.intents) {
		const r = resources.get(i.resourceId);
		requireDomain(r && v.intent(i.definition), code);
		const sem = semantics.get(r.semanticsId);
		requireDomain(sem, code);
		compatibleIntent(i.definition, r, i.operation, sem);
		const allowed = effectiveOperations.some(
			(x) => x.resourceId === r.id && x.operation === i.operation,
		);
		if (allowed) executableIntentIds.push(i.id);
		if (i.id === value.defaultIntent)
			requireDomain(
				allowed && i.definition.goal === "browse",
				"OPERATION_NOT_ALLOWED",
			);
	}
	requireDomain(
		executableIntentIds.includes(value.defaultIntent),
		"OPERATION_NOT_ALLOWED",
	);
	requireDomain(performance.now() - started <= 100, "MANIFEST_LIMIT_EXCEEDED");
	return deepFreeze({
		manifest: value,
		registryRevision: registry.revision,
		effectiveOperations,
		executableIntentIds,
	});
}
