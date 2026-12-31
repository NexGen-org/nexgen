import type { ValidateFunction } from "ajv";
import { parseBoundedIntegerJson } from "../bounded-integer-json.ts";
import type {
	DataSchema,
	FieldSchema,
	Semantics,
	ValidatedManifest,
} from "./manifest.ts";
import {
	DomainValidationError,
	deepFreeze,
	type ReadOperation,
	requireDomain,
	unique,
} from "./registry.ts";

export type Scalar = string | number | boolean;
export interface ResourceGet {
	domainId: string;
	resourceId: string;
	id: string;
}
export interface ResourceQuery {
	domainId: string;
	resourceId: string;
	filters: { field: string; operator: string; value: Scalar | Scalar[] }[];
	sort: { field: string; direction: "asc" | "desc" }[];
	pagination: { limit: number; offset: number; collectionRevision?: string };
}
const invalid = "QUERY_INVALID";
const resultInvalid = "RESOURCE_RESULT_INVALID";
function decode(bytes: Uint8Array, code: string): unknown {
	try {
		return parseBoundedIntegerJson(bytes);
	} catch (error) {
		throw new DomainValidationError(
			error instanceof RangeError && /^JSON /.test(error.message)
				? "RESOURCE_LIMIT_EXCEEDED"
				: code,
		);
	}
}
function own<T>(map: Record<string, T>, k: string): T | undefined {
	return Object.hasOwn(map, k) ? map[k] : undefined;
}
export function recordId(value: string): boolean {
	return /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}(?![\s\S])/.test(value);
}
function metadata(
	m: ValidatedManifest,
	domainId: string,
	resourceId: string,
	op: ReadOperation,
) {
	requireDomain(
		m.manifest.domainId === domainId &&
			m.effectiveOperations.some(
				(x) => x.resourceId === resourceId && x.operation === op,
			),
		"OPERATION_NOT_ALLOWED",
	);
	const r = m.manifest.resources.find((x) => x.id === resourceId);
	requireDomain(r, "OPERATION_NOT_ALLOWED");
	const schema = m.manifest.schemas[r.schemaId];
	const sem = m.manifest.semantics[r.semanticsId];
	return {
		r,
		schema: schema.definition as DataSchema,
		sem: sem.definition as Semantics,
		schemaVersion: schema.version,
		semanticRevision: sem.revision,
	};
}
function validScalar(
	value: Scalar,
	f: FieldSchema,
	substring = false,
): boolean {
	if (f.type === "string")
		return (
			typeof value === "string" &&
			[...value].length <= (f.maxLength ?? 0) &&
			(!substring || value.length > 0) &&
			(substring || !f.enum || f.enum.includes(value))
		);
	if (f.type === "boolean") return typeof value === "boolean";
	return (
		typeof value === "number" &&
		Number.isSafeInteger(value) &&
		value >= (f.minimum ?? Number.MIN_SAFE_INTEGER) &&
		value <= (f.maximum ?? Number.MAX_SAFE_INTEGER) &&
		(!f.enum || f.enum.includes(value))
	);
}
/** Offline exact typed predicate validation, independent of network operation. */
export function validateFilterValues(
	filters: ResourceQuery["filters"],
	schema: DataSchema,
	sem: Semantics,
) {
	for (const f of filters) {
		const prop = own(schema.properties, f.field);
		requireDomain(
			prop &&
				schema.required.includes(f.field) &&
				own(sem.query.filterable, f.field)?.includes(f.operator),
			invalid,
		);
		const vals = Array.isArray(f.value) ? f.value : [f.value];
		requireDomain(
			vals.every((v) => validScalar(v, prop, f.operator === "contains")),
			invalid,
		);
	}
}
/** Offline request validation only; cannot grant execution authority. Continuations are denied until state binding exists. */
export function validateQuery(
	bytes: Uint8Array,
	m: ValidatedManifest,
	validate: ValidateFunction<ResourceQuery>,
): ResourceQuery {
	const q = decode(bytes, invalid);
	requireDomain(validate(q), invalid);
	const { schema, sem } = metadata(
		m,
		q.domainId,
		q.resourceId,
		"resource.query",
	);
	requireDomain(q.pagination.offset === 0, "CONTEXT_CHANGED");
	validateFilterValues(q.filters, schema, sem);
	requireDomain(
		unique(q.sort.map((s) => s.field)) &&
			q.sort.every((s) => sem.query.sortable.includes(s.field)),
		invalid,
	);
	return deepFreeze(q);
}
export function validateGet(
	bytes: Uint8Array,
	m: ValidatedManifest,
	validate: ValidateFunction<ResourceGet>,
): ResourceGet {
	const g = decode(bytes, invalid);
	requireDomain(validate(g) && recordId(g.id), invalid);
	metadata(m, g.domainId, g.resourceId, "resource.get");
	return deepFreeze(g);
}
interface Header {
	specVersion: string;
	domainId: string;
	resourceId: string;
	type: string;
	manifestRevision: string;
	schemaId: string;
	schemaVersion: string;
	semanticsId: string;
	semanticRevision: string;
	visibility: string;
}
export interface ResourceItem {
	id: string;
	revision: string;
	data: Record<string, Scalar>;
}
export interface ResourceResult extends Header, ResourceItem {}
export interface QueryResult extends Header {
	collectionRevision: string;
	items: ResourceItem[];
	page: { limit: number; offset: number; hasMore: boolean };
}
function validateHeader(
	h: Header,
	m: ValidatedManifest,
	domainId: string,
	resourceId: string,
	op: ReadOperation,
) {
	const meta = metadata(m, domainId, resourceId, op);
	const { r, schemaVersion, semanticRevision } = meta;
	requireDomain(
		h.specVersion === m.manifest.specVersion &&
			h.domainId === domainId &&
			h.resourceId === resourceId &&
			h.type === r.type &&
			h.manifestRevision === m.manifest.revision &&
			h.schemaId === r.schemaId &&
			h.schemaVersion === schemaVersion &&
			h.semanticsId === r.semanticsId &&
			h.semanticRevision === semanticRevision &&
			h.visibility === "public",
		resultInvalid,
	);
	return meta;
}
function validateItem(
	item: ResourceItem,
	schema: DataSchema,
	sem: Semantics,
): void {
	requireDomain(
		recordId(item.id) &&
			schema.required.every((k) => Object.hasOwn(item.data, k)),
		resultInvalid,
	);
	for (const [k, value] of Object.entries(item.data)) {
		const f = own(schema.properties, k);
		requireDomain(f && validScalar(value, f), resultInvalid);
		if (own(sem.fields, k)?.role === "primary-label")
			requireDomain(
				typeof value === "string" && value.length > 0,
				resultInvalid,
			);
	}
}
// Unicode scalar ordering (not UTF-16 code unit or locale collation).
function compare(a: Scalar, b: Scalar): number {
	if (a === b) return 0;
	if (typeof a === "number" && typeof b === "number") return a < b ? -1 : 1;
	if (typeof a === "string" && typeof b === "string") {
		const left = [...a],
			right = [...b];
		for (let i = 0; i < Math.min(left.length, right.length); i++) {
			const x = left[i].codePointAt(0) ?? 0,
				y = right[i].codePointAt(0) ?? 0;
			if (x !== y) return x < y ? -1 : 1;
		}
		return left.length < right.length ? -1 : 1;
	}
	throw new DomainValidationError(resultInvalid);
}
export function matches(
	value: Scalar,
	f: ResourceQuery["filters"][number],
): boolean {
	if (f.operator === "in")
		return Array.isArray(f.value) && f.value.includes(value);
	if (Array.isArray(f.value)) return false;
	if (f.operator === "eq") return value === f.value;
	if (f.operator === "contains")
		return (
			typeof value === "string" &&
			typeof f.value === "string" &&
			value.includes(f.value)
		);
	if (typeof value !== "number" || typeof f.value !== "number") return false;
	switch (f.operator) {
		case "gt":
			return value > f.value;
		case "gte":
			return value >= f.value;
		case "lt":
			return value < f.value;
		case "lte":
			return value <= f.value;
		default:
			return false;
	}
}
export function compareRows(
	a: ResourceItem,
	b: ResourceItem,
	sort: ResourceQuery["sort"],
): number {
	for (const s of sort) {
		const c = compare(a.data[s.field], b.data[s.field]);
		if (c !== 0) return s.direction === "asc" ? c : -c;
	}
	return compare(a.id, b.id);
}
/** Independent result checks against a previously validated request; Intent/Plan binding is a later gate. */
export function validateQueryResult(
	bytes: Uint8Array,
	m: ValidatedManifest,
	q: ResourceQuery,
	validate: ValidateFunction<QueryResult>,
): QueryResult {
	const result = decode(bytes, resultInvalid);
	requireDomain(validate(result), resultInvalid);
	const { schema, sem } = validateHeader(
		result,
		m,
		q.domainId,
		q.resourceId,
		"resource.query",
	);
	requireDomain(
		q.pagination.offset === 0 &&
			result.page.offset === q.pagination.offset &&
			result.page.limit === q.pagination.limit &&
			result.items.length <= q.pagination.limit &&
			(!result.page.hasMore || result.items.length === q.pagination.limit) &&
			unique(result.items.map((x) => x.id)),
		resultInvalid,
	);
	for (const item of result.items) {
		validateItem(item, schema, sem);
		requireDomain(
			q.filters.every((f) => matches(item.data[f.field], f)),
			resultInvalid,
		);
	}
	for (let i = 1; i < result.items.length; i++)
		requireDomain(
			compareRows(result.items[i - 1], result.items[i], q.sort) < 0,
			resultInvalid,
		);
	return deepFreeze(result);
}
export function validateGetResult(
	bytes: Uint8Array,
	m: ValidatedManifest,
	g: ResourceGet,
	validate: ValidateFunction<ResourceResult>,
): ResourceResult {
	const result = decode(bytes, resultInvalid);
	requireDomain(validate(result), resultInvalid);
	const { schema, sem } = validateHeader(
		result,
		m,
		g.domainId,
		g.resourceId,
		"resource.get",
	);
	requireDomain(result.id === g.id, resultInvalid);
	validateItem(result, schema, sem);
	return deepFreeze(result);
}
