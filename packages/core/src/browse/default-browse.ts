// Deterministic local list pipeline (default and explicit browse/search).
// No external I/O, event acceptance, arbitrary candidate execution or state authority.
import type { ValidateFunction } from "ajv";
import { parseBoundedIntegerJson } from "../bounded-integer-json.ts";
import type {
	DataSchema,
	IntentDefinition,
	Semantics,
	ValidatedManifest,
} from "../domain/manifest.ts";
import { deepFreeze, requireDomain } from "../domain/registry.ts";
import {
	type QueryResult,
	type ResourceGet,
	type ResourceQuery,
	type ResourceResult,
	type Scalar,
	validateQuery,
	validateQueryResult,
} from "../domain/resource.ts";

export type Sort = ResourceQuery["sort"];
export type Context = {
	registryRevision: string;
	manifestRevision: string;
	snapshotDigest: string;
	schemaId: string;
	schemaVersion: string;
	semanticsId: string;
	semanticRevision: string;
	policyRevision: string;
};
export type Predicate = ResourceQuery["filters"][number] & {
	semantic: {
		kind: string;
		currency?: string;
		basis?: string;
		scale?: number;
		unit?: string;
	};
};
export type Proposal = {
	domainId: string;
	resourceId: string;
	intentId: string;
	goal: "browse" | "search";
	recordIds: [];
	constraints: Predicate[];
	requirements: { sort: Sort; maxItems?: number };
	preferences: { sort: Sort };
};
export type Unapplied = Sort[number] & {
	reason: "not-supported" | "conflicts-with-required-sort" | "sort-budget";
};
export type DefaultIntent = Proposal & {
	specVersion: "0.1.0";
	source: "default" | "explicit";
	revision: string;
	context: Context;
	unappliedPreferences: Unapplied[];
};
export type IntentUpdate = {
	baseRevision: string;
	change:
		| { op: "add"; after: Predicate }
		| { op: "remove"; before: Predicate }
		| { op: "replace"; before: Predicate; after: Predicate }
		| {
				op: "replace-required-sort" | "replace-preferred-sort";
				before: Sort;
				after: Sort;
		  }
		| { op: "replace-max-items"; before: number | null; after: number | null };
};
type Candidate = {
	operations: [{ id: string; type: "resource.query"; request: ResourceQuery }];
};
export type Binding = {
	specVersion: "0.1.0";
	executionId: string;
	planId: string;
	intentRevision: string;
	intentDigest: string;
	context: Context;
	budgetId: string;
};
export type BrowsePlan = Binding & Candidate;
export type Scope = {
	kind: "page";
	limit: number;
	offset: 0;
	collectionRevision: string;
	hasMore: boolean;
	continuationAllowed: false;
	stopReason: "end-of-collection" | "intent-cap";
};
export type BrowseResult = Binding & {
	records: ResourceResult[];
	scope: Scope;
	unappliedPreferences: Unapplied[];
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
		constraints: Predicate[];
		requirements: Proposal["requirements"];
		preferences: Proposal["preferences"];
		unappliedPreferences: Unapplied[];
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
	get: ValidateFunction<ResourceGet>;
	getResult: ValidateFunction<ResourceResult>;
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
// Resolve an exact declared query goal. No proposal grants access or changes the route.
function listDeclaration(m: ValidatedManifest, p: Proposal) {
	const d = m.manifest.intents.find(
		(x) => x.id === p.intentId && x.resourceId === p.resourceId,
	);
	requireDomain(
		d &&
			m.executableIntentIds.includes(d.id) &&
			d.operation === "resource.query" &&
			p.domainId === m.manifest.domainId,
		"OPERATION_NOT_ALLOWED",
	);
	const definition = d.definition as IntentDefinition;
	const r = m.manifest.resources.find((x) => x.id === p.resourceId);
	requireDomain(
		r &&
			definition.goal === p.goal &&
			["browse", "search"].includes(p.goal) &&
			p.recordIds.length === 0 &&
			definition.defaultLimit !== undefined &&
			definition.defaultSort !== undefined &&
			m.effectiveOperations.some(
				(o) => o.resourceId === r.id && o.operation === "resource.query",
			),
		"unsupported-goal",
	);
	return { definition, r };
}
export function proposalOf<
	T extends DefaultIntent | import("./selection.ts").SelectionIntent,
>(
	i: T,
): Omit<
	T,
	"specVersion" | "source" | "revision" | "context" | "unappliedPreferences"
> {
	const {
		specVersion: _s,
		source: _source,
		revision: _rev,
		context: _ctx,
		unappliedPreferences: _notices,
		...p
	} = i;
	return p;
}
export function semanticSignature(field: Semantics["fields"][string]) {
	const { label: _label, role: _role, ...semantic } = field;
	return semantic;
}
function validSort(sort: Sort) {
	return new Set(sort.map((s) => s.field)).size === sort.length;
}
export function resolveSort(
	p: Pick<Proposal, "requirements" | "preferences">,
	definition: IntentDefinition,
	fields: Semantics["fields"],
) {
	requireDomain(
		validSort(p.requirements.sort) &&
			validSort(p.preferences.sort) &&
			p.requirements.sort.every((s) =>
				definition.allowedSort.includes(s.field),
			),
		"unsupported-constraint",
	);
	const sort = structuredClone(p.requirements.sort),
		notices: Unapplied[] = [];
	for (const pref of p.preferences.sort) {
		requireDomain(Object.hasOwn(fields, pref.field), "unsupported-constraint");
		const prior = sort.find((s) => s.field === pref.field);
		if (prior) {
			if (prior.direction !== pref.direction)
				notices.push({ ...pref, reason: "conflicts-with-required-sort" });
		} else if (!definition.allowedSort.includes(pref.field))
			notices.push({ ...pref, reason: "not-supported" });
		else if (sort.length >= 2) notices.push({ ...pref, reason: "sort-budget" });
		else sort.push(pref);
	}
	return {
		sort: sort.length ? sort : structuredClone(definition.defaultSort ?? []),
		notices,
	};
}
// Prove contradictions decidable from finite equality/in/enum sets or integer intervals.
export function consistent(
	p: Pick<Proposal, "constraints">,
	schema: DataSchema,
) {
	for (const field of new Set(p.constraints.map((c) => c.field))) {
		const prop = schema.properties[field],
			predicates = p.constraints.filter((c) => c.field === field);
		let choices: Scalar[] | undefined = prop.enum?.slice();
		let min = BigInt(prop.minimum ?? Number.MIN_SAFE_INTEGER),
			max = BigInt(prop.maximum ?? Number.MAX_SAFE_INTEGER);
		for (const c of predicates) {
			if (c.operator === "eq" || c.operator === "in") {
				const values = Array.isArray(c.value) ? c.value : [c.value];
				choices =
					choices === undefined
						? values.slice()
						: choices.filter((v) => values.includes(v));
			}
			if (typeof c.value === "number") {
				const n = BigInt(c.value);
				if (c.operator === "gt" && n + 1n > min) min = n + 1n;
				if (c.operator === "gte" && n > min) min = n;
				if (c.operator === "lt" && n - 1n < max) max = n - 1n;
				if (c.operator === "lte" && n < max) max = n;
			}
		}
		requireDomain(min <= max, "constraint-conflict");
		if (choices !== undefined)
			requireDomain(
				choices.some(
					(v) =>
						(typeof v !== "number" || (BigInt(v) >= min && BigInt(v) <= max)) &&
						predicates.every(
							(c) =>
								c.operator !== "contains" ||
								(typeof v === "string" &&
									typeof c.value === "string" &&
									v.includes(c.value)),
						),
				),
				"constraint-conflict",
			);
	}
}
// AND predicates and in-set members are order-insensitive; types are never coerced.
function sameFilter(
	a: ResourceQuery["filters"][number],
	b: ResourceQuery["filters"][number],
): boolean {
	if (a.field !== b.field || a.operator !== b.operator) return false;
	if (a.operator === "in" && Array.isArray(a.value) && Array.isArray(b.value)) {
		const x = a.value,
			y = b.value;
		return (
			x.length === y.length && x.every((v) => y.some((w) => typedEqual(v, w)))
		);
	}
	return typedEqual(a.value, b.value);
}
function sameFilters(
	a: ResourceQuery["filters"],
	b: ResourceQuery["filters"],
): boolean {
	return (
		a.length === b.length &&
		a.every((v) => b.some((w) => sameFilter(v, w))) &&
		b.every((v) => a.some((w) => sameFilter(v, w)))
	);
}
function queryFor(
	p: Proposal,
	m: ValidatedManifest,
): { query: ResourceQuery; notices: Unapplied[] } {
	const { definition, r } = listDeclaration(m, p);
	const fields = (m.manifest.semantics[r.semanticsId].definition as Semantics)
		.fields;
	requireDomain(
		p.constraints.every(
			(c) =>
				Object.hasOwn(fields, c.field) &&
				Object.hasOwn(definition.allowedFilters, c.field) &&
				definition.allowedFilters[c.field].includes(c.operator) &&
				typedEqual(c.semantic, semanticSignature(fields[c.field])),
		),
		"unsupported-constraint",
	);
	const { sort, notices } = resolveSort(p, definition, fields);
	requireDomain(
		p.constraints.every(
			(c, i) => !p.constraints.slice(0, i).some((x) => sameFilter(x, c)),
		),
		"invalid-input",
	);
	return {
		query: {
			domainId: p.domainId,
			resourceId: p.resourceId,
			filters: p.constraints.map(({ semantic: _semantic, ...c }) => c),
			sort,
			pagination: {
				offset: 0,
				limit: Math.min(
					definition.defaultLimit ?? 0,
					p.requirements.maxItems ?? 50,
				),
			},
		},
		notices,
	};
}
export function resolveExplicit(
	p: Proposal,
	m: ValidatedManifest,
	snapshotDigest: string,
	revision: string,
	policyRevision: string,
	v: BrowseValidators,
): DefaultIntent {
	const { r } = listDeclaration(m, p);
	const { query, notices } = queryFor(p, m);
	const i: DefaultIntent = {
		...structuredClone(p),
		specVersion: "0.1.0",
		source: "explicit",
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
		unappliedPreferences: notices,
	};
	requireDomain(v.resolved(i), "invalid-input");
	try {
		validateQuery(bytes(query), m, v.query);
	} catch {
		requireDomain(false, "unsupported-constraint");
	}
	consistent(p, m.manifest.schemas[r.schemaId].definition as DataSchema);
	return deepFreeze(i);
}
export function applyIntentUpdate(
	prior: DefaultIntent,
	patch: IntentUpdate,
): Proposal {
	requireDomain(patch.baseRevision === prior.revision, "STATE_CONFLICT");
	const p = structuredClone(proposalOf(prior)),
		c = patch.change;
	switch (c.op) {
		case "add":
			requireDomain(
				!p.constraints.some((x) => typedEqual(x, c.after)),
				"invalid-input",
			);
			p.constraints.push(c.after);
			break;
		case "remove":
		case "replace": {
			const pos = p.constraints.findIndex((x) => typedEqual(x, c.before));
			requireDomain(pos >= 0, "STATE_CONFLICT");
			if (c.op === "remove") p.constraints.splice(pos, 1);
			else {
				requireDomain(
					!p.constraints.some((x) => typedEqual(x, c.after)),
					"invalid-input",
				);
				p.constraints[pos] = c.after;
			}
			break;
		}
		case "replace-required-sort":
		case "replace-preferred-sort": {
			const target =
				c.op === "replace-required-sort" ? p.requirements : p.preferences;
			requireDomain(typedEqual(target.sort, c.before), "STATE_CONFLICT");
			target.sort = c.after;
			break;
		}
		case "replace-max-items":
			requireDomain(
				(p.requirements.maxItems ?? null) === c.before,
				"STATE_CONFLICT",
			);
			if (c.after === null) delete p.requirements.maxItems;
			else p.requirements.maxItems = c.after;
			break;
	}
	requireDomain(!typedEqual(p, proposalOf(prior)), "invalid-input");
	return p;
}
export function compileDefault(
	intent: DefaultIntent,
	m: ValidatedManifest,
): Candidate {
	return {
		operations: [
			{
				id: "op-001",
				type: "resource.query",
				request: queryFor(intent, m).query,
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
	const expected =
		intent.source === "default"
			? resolveDefault(m, snapshotDigest, intent.revision, policyRevision, v)
			: resolveExplicit(
					proposalOf(intent),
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
	const expectedQuery = queryFor(expected, m).query;
	requireDomain(op.type === "resource.query", "PLAN_INVALID");
	const q = validateQuery(bytes(op.request), m, v.query);
	requireDomain(
		q.domainId === intent.domainId &&
			q.resourceId === intent.resourceId &&
			sameFilters(q.filters, expectedQuery.filters) &&
			typedEqual(q.sort, expectedQuery.sort) &&
			q.pagination.limit === expectedQuery.pagination.limit &&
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
export function binding(b: Binding): Binding {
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
	const q = queryFor(intent, m).query;
	const checked = validateQueryResult(
		bytes(res.results[0].response),
		m,
		q,
		v.queryResult,
	);
	// No state/continuation is wired yet: fail explicitly on a partial page rather than fabricate a stop reason.
	const cap = intent.requirements.maxItems;
	const capped =
		cap !== undefined && cap - checked.items.length < checked.page.limit;
	requireDomain(
		!checked.page.hasMore || capped,
		"CONTINUATION_NOT_IMPLEMENTED",
	);
	const { items, page, collectionRevision, ...header } = checked;
	const result: BrowseResult = {
		...binding(plan),
		records: items.map((item) => ({ ...header, ...item })),
		scope: {
			kind: "page",
			offset: 0,
			limit: page.limit,
			collectionRevision,
			hasMore: page.hasMore,
			continuationAllowed: false,
			stopReason: page.hasMore ? "intent-cap" : "end-of-collection",
		},
		unappliedPreferences: structuredClone(intent.unappliedPreferences),
	};
	requireDomain(v.result(result), "RESOURCE_RESULT_INVALID");
	return deepFreeze(result);
}
export function fieldOrder(fields: Semantics["fields"]): string[] {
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
	const { r } = listDeclaration(m, intent);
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
			constraints: structuredClone(intent.constraints),
			requirements: structuredClone(intent.requirements),
			preferences: structuredClone(intent.preferences),
			unappliedPreferences: structuredClone(result.unappliedPreferences),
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
	const { r } = listDeclaration(m, intent),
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
