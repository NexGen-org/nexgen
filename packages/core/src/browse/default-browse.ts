// M1-03 first slice: default browse only. Protocol and platform independent.
// No external I/O, event acceptance, arbitrary candidate execution or state authority.
import type { ValidateFunction } from "ajv";
import { parseBoundedIntegerJson } from "../bounded-integer-json.ts";
import type {
	IntentDefinition,
	Semantics,
	ValidatedManifest,
} from "../domain/manifest.ts";
import { deepFreeze, requireDomain } from "../domain/registry.ts";
import {
	type ResourceQuery,
	type QueryResult,
	type ResourceResult,
	validateQuery,
	validateQueryResult,
} from "../domain/resource.ts";

export type Sort = ResourceQuery["sort"];
type Context = {
	registryRevision: string;
	manifestRevision: string;
	snapshotDigest: string;
	schemaId: string;
	schemaVersion: string;
	semanticsId: string;
	semanticRevision: string;
	policyRevision: string;
};
export type DefaultIntent = {
	specVersion: "0.1.0";
	source: "default";
	revision: string;
	context: Context;
	domainId: string;
	resourceId: string;
	intentId: string;
	goal: "browse";
	recordIds: [];
	constraints: [];
	requirements: { sort: [] };
	preferences: { sort: [] };
	unappliedPreferences: [];
};
type Candidate = {
	operations: [{ id: string; type: "resource.query"; request: ResourceQuery }];
};
type Binding = {
	specVersion: "0.1.0";
	executionId: string;
	planId: string;
	intentRevision: string;
	intentDigest: string;
	context: Context;
	budgetId: string;
};
export type BrowsePlan = Binding & Candidate;
type Scope = {
	kind: "page";
	limit: number;
	offset: 0;
	collectionRevision: string;
	hasMore: false;
	continuationAllowed: false;
	stopReason: "end-of-collection";
};
export type BrowseResult = Binding & {
	records: ResourceResult[];
	scope: Scope;
	unappliedPreferences: [];
};
export type BrowsePresentation = {
	specVersion: "0.1.0";
	binding: Binding;
	ir: {
		id: string;
		specVersion: "0.1.0";
		purpose: "list";
		dataRef: string;
		fields: string[];
		hints: { layout: "stack"; density: "comfortable" };
	};
	dataModel: {
		id: string;
		domainId: string;
		resourceId: string;
		fields: Semantics["fields"];
		records: ResourceResult[];
		scope: Scope;
		constraints: [];
		requirements: { sort: [] };
		preferences: { sort: [] };
		unappliedPreferences: [];
		effectiveSort: Sort;
	};
};
export interface BrowseValidators {
	resolved: ValidateFunction<DefaultIntent>;
	candidate: ValidateFunction<Candidate>;
	plan: ValidateFunction<BrowsePlan>;
	executionResponses: ValidateFunction;
	result: ValidateFunction<BrowseResult>;
	presentation: ValidateFunction<BrowsePresentation>;
	query: ValidateFunction<ResourceQuery>;
	queryResult: ValidateFunction<QueryResult>;
}
export const bytes = (v: unknown) =>
	new TextEncoder().encode(JSON.stringify(v));
/** Strict recursive typed equality, unordered object keys, ordered array items. */
export function typedEqual(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (
		typeof a !== typeof b ||
		a === null ||
		b === null ||
		typeof a !== "object" ||
		typeof b !== "object"
	)
		return false;
	if (Array.isArray(a) || Array.isArray(b))
		return (
			Array.isArray(a) &&
			Array.isArray(b) &&
			a.length === b.length &&
			a.every((x, i) => typedEqual(x, b[i]))
		);
	const x = a as Record<string, unknown>,
		y = b as Record<string, unknown>;
	return (
		Object.keys(x).length === Object.keys(y).length &&
		Object.keys(x).every((k) => Object.hasOwn(y, k) && typedEqual(x[k], y[k]))
	);
}
function declaration(m: ValidatedManifest) {
	const d = m.manifest.intents.find((x) => x.id === m.manifest.defaultIntent);
	requireDomain(
		d &&
			m.executableIntentIds.includes(d.id) &&
			d.operation === "resource.query",
		"OPERATION_NOT_ALLOWED",
	);
	const definition = d.definition as IntentDefinition;
	const r = m.manifest.resources.find((x) => x.id === d.resourceId);
	requireDomain(
		r &&
			definition.goal === "browse" &&
			definition.defaultLimit !== undefined &&
			definition.defaultSort !== undefined &&
			m.effectiveOperations.some(
				(o) => o.resourceId === r.id && o.operation === "resource.query",
			),
		"OPERATION_NOT_ALLOWED",
	);
	return { d, definition, r };
}
export function resolveDefault(
	m: ValidatedManifest,
	snapshotDigest: string,
	revision: string,
	policyRevision: string,
	v: BrowseValidators,
): DefaultIntent {
	const { d, r } = declaration(m);
	const intent: DefaultIntent = {
		specVersion: "0.1.0",
		source: "default",
		revision,
		context: {
			registryRevision: m.registryRevision,
			manifestRevision: m.manifest.revision,
			snapshotDigest,
			schemaId: r.schemaId,
			schemaVersion: m.manifest.schemas[r.schemaId].version,
			semanticsId: r.semanticsId,
			semanticRevision: m.manifest.semantics[r.semanticsId].revision,
			policyRevision,
		},
		domainId: m.manifest.domainId,
		resourceId: r.id,
		intentId: d.id,
		goal: "browse",
		recordIds: [],
		constraints: [],
		requirements: { sort: [] },
		preferences: { sort: [] },
		unappliedPreferences: [],
	};
	requireDomain(v.resolved(intent), "INTENT_INVALID");
	return deepFreeze(intent);
}
export function compileDefault(
	intent: DefaultIntent,
	m: ValidatedManifest,
): Candidate {
	const { definition } = declaration(m);
	return {
		operations: [
			{
				id: "op-001",
				type: "resource.query",
				request: {
					domainId: intent.domainId,
					resourceId: intent.resourceId,
					filters: [],
					sort: structuredClone(definition.defaultSort ?? []),
					pagination: { limit: definition.defaultLimit ?? 0, offset: 0 },
				},
			},
		],
	};
}
/** Independent of compiler: compare each candidate restriction to trusted acquisition and declaration, then schema/Resource validation. */
export function validateDefaultPlan(
	raw: Uint8Array,
	intent: DefaultIntent,
	m: ValidatedManifest,
	snapshotDigest: string,
	policyRevision: string,
	ids: { executionId: string; planId: string; budgetId: string },
	digest: (data: Uint8Array) => string,
	v: BrowseValidators,
): BrowsePlan {
	const expected = resolveDefault(
		m,
		snapshotDigest,
		intent.revision,
		policyRevision,
		v,
	);
	requireDomain(typedEqual(intent, expected), "CONTEXT_CHANGED");
	const parsed = parseBoundedIntegerJson(raw);
	requireDomain(
		v.candidate(parsed) && parsed.operations.length === 1,
		"PLAN_INVALID",
	);
	const op = parsed.operations[0];
	const { definition } = declaration(m);
	requireDomain(op.type === "resource.query", "PLAN_INVALID");
	const q = validateQuery(bytes(op.request), m, v.query);
	requireDomain(
		q.domainId === intent.domainId &&
			q.resourceId === intent.resourceId &&
			q.filters.length === 0 &&
			typedEqual(q.sort, definition.defaultSort) &&
			q.pagination.limit === definition.defaultLimit &&
			q.pagination.offset === 0 &&
			!Object.hasOwn(q.pagination, "collectionRevision"),
		"PLAN_SEMANTIC_MISMATCH",
	);
	const plan: BrowsePlan = {
		specVersion: "0.1.0",
		...ids,
		intentRevision: intent.revision,
		intentDigest: digest(bytes(intent)),
		context: intent.context,
		operations: parsed.operations,
	};
	requireDomain(v.plan(plan), "PLAN_INVALID");
	return deepFreeze(plan);
}
function binding(b: Binding): Binding {
	return {
		specVersion: b.specVersion,
		executionId: b.executionId,
		planId: b.planId,
		intentRevision: b.intentRevision,
		intentDigest: b.intentDigest,
		context: b.context,
		budgetId: b.budgetId,
	};
}
/** Independently check one execution response against the authoritative default intent, not merely candidate values. */
export function validateDefaultResult(
	raw: unknown,
	plan: BrowsePlan,
	intent: DefaultIntent,
	m: ValidatedManifest,
	snapshotDigest: string,
	policyRevision: string,
	digest: (data: Uint8Array) => string,
	v: BrowseValidators,
): BrowseResult {
	const rechecked = validateDefaultPlan(
		bytes({ operations: plan.operations }),
		intent,
		m,
		snapshotDigest,
		policyRevision,
		{
			executionId: plan.executionId,
			planId: plan.planId,
			budgetId: plan.budgetId,
		},
		digest,
		v,
	);
	requireDomain(typedEqual(plan, rechecked), "PLAN_INVALID");
	requireDomain(v.executionResponses(raw), "RESOURCE_RESULT_INVALID");
	const res = raw as {
		executionId: string;
		planId: string;
		results: { operationId: string; type: string; response: QueryResult }[];
	};
	requireDomain(
		res.executionId === plan.executionId &&
			res.planId === plan.planId &&
			res.results.length === 1 &&
			res.results[0].operationId === plan.operations[0].id &&
			res.results[0].type === "resource.query",
		"RESOURCE_RESULT_INVALID",
	);
	const { definition } = declaration(m);
	const q: ResourceQuery = {
		domainId: intent.domainId,
		resourceId: intent.resourceId,
		filters: [],
		sort: structuredClone(definition.defaultSort ?? []),
		pagination: { limit: definition.defaultLimit ?? 0, offset: 0 },
	};
	const checked = validateQueryResult(
		bytes(res.results[0].response),
		m,
		q,
		v.queryResult,
	);
	// No state/continuation is wired yet: fail explicitly on a partial page rather than fabricate a stop reason.
	requireDomain(!checked.page.hasMore, "CONTINUATION_NOT_IMPLEMENTED");
	const { items, page, collectionRevision, ...header } = checked;
	const result: BrowseResult = {
		...binding(plan),
		records: items.map((item) => ({ ...header, ...item })),
		scope: {
			kind: "page",
			offset: 0,
			limit: page.limit,
			collectionRevision,
			hasMore: false,
			continuationAllowed: false,
			stopReason: "end-of-collection",
		},
		unappliedPreferences: [],
	};
	requireDomain(v.result(result), "RESOURCE_RESULT_INVALID");
	return deepFreeze(result);
}
function fieldOrder(fields: Semantics["fields"]): string[] {
	return Object.keys(fields).sort((a, b) => {
		const x = fields[a].role === "primary-label",
			y = fields[b].role === "primary-label";
		return x === y ? (a < b ? -1 : a > b ? 1 : 0) : x ? -1 : 1;
	});
}
export function generatePresentation(
	result: BrowseResult,
	plan: BrowsePlan,
	intent: DefaultIntent,
	m: ValidatedManifest,
	ids: { presentationId: string; dataId: string },
): BrowsePresentation {
	const { r } = declaration(m);
	const fields = (m.manifest.semantics[r.semanticsId].definition as Semantics)
		.fields;
	return {
		specVersion: "0.1.0",
		binding: binding(plan),
		ir: {
			id: ids.presentationId,
			specVersion: "0.1.0",
			purpose: "list",
			dataRef: ids.dataId,
			fields: fieldOrder(fields),
			hints: { layout: "stack", density: "comfortable" },
		},
		dataModel: {
			id: ids.dataId,
			domainId: intent.domainId,
			resourceId: intent.resourceId,
			fields: structuredClone(fields),
			records: structuredClone(result.records),
			scope: structuredClone(result.scope),
			constraints: [],
			requirements: { sort: [] },
			preferences: { sort: [] },
			unappliedPreferences: [],
			effectiveSort: structuredClone(plan.operations[0].request.sort),
		},
	};
}
export function validatePresentation(
	raw: unknown,
	result: BrowseResult,
	plan: BrowsePlan,
	intent: DefaultIntent,
	m: ValidatedManifest,
	ids: { presentationId: string; dataId: string },
	v: BrowseValidators,
): BrowsePresentation {
	requireDomain(v.presentation(raw), "PRESENTATION_INVALID");
	const p = raw,
		d = p.dataModel;
	const { r } = declaration(m),
		fields = (m.manifest.semantics[r.semanticsId].definition as Semantics)
			.fields;
	const primary = Object.keys(fields).filter(
		(k) => fields[k].role === "primary-label",
	);
	const rest = Object.keys(fields)
		.filter((k) => !primary.includes(k))
		.sort();
	requireDomain(
		typedEqual(p.binding, binding(plan)) &&
			typedEqual(p.binding, binding(result)),
		"PRESENTATION_BINDING_MISMATCH",
	);
	requireDomain(
		p.ir.id === ids.presentationId &&
			d.id === ids.dataId &&
			p.ir.dataRef === d.id &&
			d.id !== p.ir.id &&
			p.ir.purpose === "list" &&
			typedEqual(p.ir.fields, [...primary, ...rest]) &&
			p.ir.hints?.layout === "stack" &&
			p.ir.hints.density === "comfortable" &&
			d.domainId === intent.domainId &&
			d.resourceId === intent.resourceId &&
			typedEqual(d.fields, fields) &&
			typedEqual(d.records, result.records) &&
			typedEqual(d.scope, result.scope) &&
			typedEqual(d.constraints, intent.constraints) &&
			typedEqual(d.requirements, intent.requirements) &&
			typedEqual(d.preferences, intent.preferences) &&
			typedEqual(d.unappliedPreferences, result.unappliedPreferences) &&
			typedEqual(d.effectiveSort, plan.operations[0].request.sort),
		"PRESENTATION_SEMANTIC_MISMATCH",
	);
	requireDomain(
		bytes(p.ir).length <= 16384 && bytes(p).length <= 2097152,
		"PRESENTATION_LIMIT_EXCEEDED",
	);
	return deepFreeze(p);
}
