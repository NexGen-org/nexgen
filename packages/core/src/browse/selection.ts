// Deterministic selected read. Core does not receive a UI handler or arbitrary route.
import { parseBoundedIntegerJson } from "../bounded-integer-json.ts";
import type {
	DataSchema,
	IntentDefinition,
	Semantics,
	ValidatedManifest,
} from "../domain/manifest.ts";
import { deepFreeze, requireDomain } from "../domain/registry.ts";
import {
	compareRows,
	matches,
	type ResourceGet,
	type ResourceResult,
	recordId,
	validateFilterValues,
	validateGet,
	validateGetResult,
} from "../domain/resource.ts";
import {
	type Binding,
	type BrowsePresentation,
	type BrowseValidators,
	binding,
	bytes,
	type Context,
	consistent,
	type DefaultIntent,
	fieldOrder,
	type Proposal,
	proposalOf,
	resolveSort,
	semanticSignature,
	typedEqual,
	type Unapplied,
} from "./default-browse.ts";

export type Navigation = {
	target: "detail" | "compare";
	intentId: string;
	recordIds: string[];
};
export type SelectionProposal = Omit<Proposal, "goal" | "recordIds"> & {
	goal: "detail" | "compare";
	recordIds: string[];
};
export type SelectionIntent = SelectionProposal & {
	specVersion: "0.1.0";
	source: "explicit";
	revision: string;
	context: Context;
	unappliedPreferences: Unapplied[];
};
export type ReadIntent = DefaultIntent | SelectionIntent;
export type ReadProposal = Proposal | SelectionProposal;
export const isList = (i: ReadProposal): i is Proposal =>
	i.goal === "browse" || i.goal === "search";
export const isListIntent = (i: ReadIntent): i is DefaultIntent => isList(i);
type GetOperation = { id: string; type: "resource.get"; request: ResourceGet };
type SelectionCandidate = { operations: GetOperation[] };
export type SelectionPlan = Binding & SelectionCandidate;
export type SelectionScope = { kind: "selection"; recordIds: string[] };
export type SelectionResult = Binding & {
	records: ResourceResult[];
	scope: SelectionScope;
	unappliedPreferences: Unapplied[];
};
export type SelectionPresentation = Omit<
	BrowsePresentation,
	"ir" | "dataModel"
> & {
	ir: Omit<BrowsePresentation["ir"], "purpose"> & {
		purpose: "detail" | "compare";
	};
	dataModel: Omit<BrowsePresentation["dataModel"], "scope"> & {
		scope: SelectionScope;
	};
};
export type ReadPresentation = BrowsePresentation | SelectionPresentation;

/** Carry every obligation from the accepted list; never accept a new client-supplied prior. */
export function navigationProposal(
	prior: DefaultIntent,
	visible: readonly string[],
	nav: Navigation,
): SelectionProposal {
	requireDomain(
		nav.recordIds.length > 0 &&
			nav.recordIds.every((id) => visible.includes(id)) &&
			new Set(nav.recordIds).size === nav.recordIds.length,
		"OPERATION_NOT_ALLOWED",
	);
	requireDomain(
		nav.target === "detail"
			? nav.recordIds.length === 1
			: nav.recordIds.length >= 2 && nav.recordIds.length <= 5,
		"OPERATION_NOT_ALLOWED",
	);
	return {
		...structuredClone(proposalOf(prior)),
		goal: nav.target,
		intentId: nav.intentId,
		recordIds: nav.recordIds.slice(),
	};
}
function declaration(p: SelectionProposal, m: ValidatedManifest) {
	const r = m.manifest.resources.find((x) => x.id === p.resourceId);
	const d = m.manifest.intents.find(
		(x) => x.id === p.intentId && x.resourceId === p.resourceId,
	);
	requireDomain(
		r &&
			d &&
			m.manifest.domainId === p.domainId &&
			d.operation === "resource.get" &&
			m.executableIntentIds.includes(d.id) &&
			m.effectiveOperations.some(
				(o) => o.resourceId === r.id && o.operation === "resource.get",
			),
		"OPERATION_NOT_ALLOWED",
	);
	const def = d.definition as IntentDefinition;
	requireDomain(
		def.goal === p.goal &&
			(p.goal === "detail"
				? p.recordIds.length === 1
				: p.goal === "compare" &&
					p.recordIds.length >= 2 &&
					p.recordIds.length <= 5) &&
			new Set(p.recordIds).size === p.recordIds.length &&
			p.recordIds.every(recordId),
		"unsupported-goal",
	);
	return {
		r,
		def,
		sem: m.manifest.semantics[r.semanticsId].definition as Semantics,
		schema: m.manifest.schemas[r.schemaId].definition as DataSchema,
	};
}
export function selectionSort(p: SelectionProposal, m: ValidatedManifest) {
	const { def, sem } = declaration(p, m);
	// No declaration default sort for GET selection; deterministic ID tie-break applies.
	return resolveSort(p, { ...def, defaultSort: [] }, sem.fields);
}
export function resolveSelection(
	p: SelectionProposal,
	m: ValidatedManifest,
	snapshotDigest: string,
	revision: string,
	policyRevision: string,
	v: BrowseValidators,
): SelectionIntent {
	const { r, def, sem, schema } = declaration(p, m);
	requireDomain(
		p.requirements.maxItems === undefined ||
			p.recordIds.length <= p.requirements.maxItems,
		"unsupported-constraint",
	);
	requireDomain(
		p.constraints.every(
			(c) =>
				Object.hasOwn(sem.fields, c.field) &&
				Object.hasOwn(def.allowedFilters, c.field) &&
				def.allowedFilters[c.field].includes(c.operator) &&
				typedEqual(c.semantic, semanticSignature(sem.fields[c.field])),
		),
		"unsupported-constraint",
	);
	const { notices } = selectionSort(p, m);
	const i: SelectionIntent = {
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
		validateFilterValues(p.constraints, schema, sem);
	} catch {
		requireDomain(false, "unsupported-constraint");
	}
	consistent(p, schema);
	return deepFreeze(i);
}
export function compileSelection(i: SelectionIntent): SelectionCandidate {
	return {
		operations: i.recordIds.map((id, n) => ({
			id: `op-${String(n + 1).padStart(3, "0")}`,
			type: "resource.get",
			request: { domainId: i.domainId, resourceId: i.resourceId, id },
		})),
	};
}
export function validateSelectionPlan(
	raw: Uint8Array,
	i: SelectionIntent,
	m: ValidatedManifest,
	snapshotDigest: string,
	policyRevision: string,
	ids: { executionId: string; planId: string; budgetId: string },
	digest: (b: Uint8Array) => string,
	v: BrowseValidators,
): SelectionPlan {
	const expected = resolveSelection(
		proposalOf(i),
		m,
		snapshotDigest,
		i.revision,
		policyRevision,
		v,
	);
	requireDomain(typedEqual(expected, i), "CONTEXT_CHANGED");
	const parsed = parseBoundedIntegerJson(raw);
	requireDomain(v.candidate(parsed), "PLAN_INVALID");
	const c = parsed as unknown as SelectionCandidate;
	requireDomain(
		c.operations.length === i.recordIds.length &&
			new Set(c.operations.map((x) => x.id)).size === c.operations.length,
		"PLAN_INVALID",
	);
	for (const [n, op] of c.operations.entries()) {
		requireDomain(op.type === "resource.get", "PLAN_INVALID");
		const g = validateGet(bytes(op.request), m, v.get);
		requireDomain(
			g.domainId === i.domainId &&
				g.resourceId === i.resourceId &&
				g.id === i.recordIds[n],
			"PLAN_INTENT_MISMATCH",
		);
	}
	const plan: SelectionPlan = {
		specVersion: "0.1.0",
		...ids,
		intentRevision: i.revision,
		intentDigest: digest(bytes(i)),
		context: i.context,
		operations: c.operations,
	};
	requireDomain(v.plan(plan), "PLAN_INVALID");
	return deepFreeze(plan);
}
/** Validate each GET before the next one; hard predicates are not GET query parameters. */
export function validateSelectedRecord(
	raw: unknown,
	request: ResourceGet,
	i: SelectionIntent,
	m: ValidatedManifest,
	v: BrowseValidators,
): ResourceResult {
	const record = validateGetResult(bytes(raw), m, request, v.getResult);
	requireDomain(
		i.constraints.every(
			(f) =>
				Object.hasOwn(record.data, f.field) && matches(record.data[f.field], f),
		),
		"INTENT_CONSTRAINT_VIOLATION",
	);
	return record;
}
export function validateSelectionResult(
	raw: unknown,
	plan: SelectionPlan,
	i: SelectionIntent,
	m: ValidatedManifest,
	snapshotDigest: string,
	policyRevision: string,
	digest: (b: Uint8Array) => string,
	v: BrowseValidators,
): SelectionResult {
	const checked = validateSelectionPlan(
		bytes({ operations: plan.operations }),
		i,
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
	requireDomain(
		typedEqual(plan, checked) && v.executionResponses(raw),
		"RESOURCE_RESULT_INVALID",
	);
	const envelope = raw as {
		executionId: string;
		planId: string;
		results: { operationId: string; type: string; response: ResourceResult }[];
	};
	requireDomain(
		envelope.executionId === plan.executionId &&
			envelope.planId === plan.planId &&
			envelope.results.length === plan.operations.length,
		"RESOURCE_RESULT_INVALID",
	);
	const records = envelope.results.map((r, n) => {
		const op = plan.operations[n];
		requireDomain(
			r.operationId === op.id && r.type === "resource.get",
			"RESOURCE_RESULT_INVALID",
		);
		return validateSelectedRecord(r.response, op.request, i, m, v);
	});
	requireDomain(
		new Set(records.map((r) => r.id)).size === i.recordIds.length,
		"RESOURCE_RESULT_INVALID",
	);
	const { sort } = selectionSort(i, m);
	records.sort((a, b) => compareRows(a, b, sort));
	const result: SelectionResult = {
		...binding(plan),
		records,
		scope: { kind: "selection", recordIds: i.recordIds.slice() },
		unappliedPreferences: structuredClone(i.unappliedPreferences),
	};
	requireDomain(v.result(result), "RESOURCE_RESULT_INVALID");
	return deepFreeze(result);
}
export function generateSelectionPresentation(
	result: SelectionResult,
	plan: SelectionPlan,
	i: SelectionIntent,
	m: ValidatedManifest,
	ids: { presentationId: string; dataId: string },
): SelectionPresentation {
	const { sem } = declaration(i, m);
	return {
		specVersion: "0.1.0",
		binding: binding(plan),
		ir: {
			id: ids.presentationId,
			specVersion: "0.1.0",
			purpose: i.goal,
			dataRef: ids.dataId,
			fields: fieldOrder(sem.fields),
			hints: { layout: "stack", density: "comfortable" },
		},
		dataModel: {
			id: ids.dataId,
			domainId: i.domainId,
			resourceId: i.resourceId,
			fields: structuredClone(sem.fields),
			records: structuredClone(result.records),
			scope: structuredClone(result.scope),
			constraints: structuredClone(i.constraints),
			requirements: structuredClone(i.requirements),
			preferences: structuredClone(i.preferences),
			unappliedPreferences: structuredClone(result.unappliedPreferences),
			effectiveSort: selectionSort(i, m).sort,
		},
	};
}
export function validateSelectionPresentation(
	raw: unknown,
	result: SelectionResult,
	plan: SelectionPlan,
	i: SelectionIntent,
	m: ValidatedManifest,
	ids: { presentationId: string; dataId: string },
	v: BrowseValidators,
): SelectionPresentation {
	requireDomain(v.presentation(raw), "PRESENTATION_INVALID");
	const p = raw as unknown as SelectionPresentation,
		d = p.dataModel,
		{ sem } = declaration(i, m);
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
			p.ir.purpose === i.goal &&
			typedEqual(p.ir.fields, fieldOrder(sem.fields)) &&
			p.ir.hints?.layout === "stack" &&
			p.ir.hints.density === "comfortable" &&
			d.domainId === i.domainId &&
			d.resourceId === i.resourceId &&
			typedEqual(d.fields, sem.fields) &&
			typedEqual(d.records, result.records) &&
			typedEqual(d.scope, result.scope) &&
			typedEqual(d.constraints, i.constraints) &&
			typedEqual(d.requirements, i.requirements) &&
			typedEqual(d.preferences, i.preferences) &&
			typedEqual(d.unappliedPreferences, result.unappliedPreferences) &&
			typedEqual(d.effectiveSort, selectionSort(i, m).sort),
		"PRESENTATION_SEMANTIC_MISMATCH",
	);
	requireDomain(
		bytes(p.ir).length <= 16384 && bytes(p).length <= 2097152,
		"PRESENTATION_LIMIT_EXCEEDED",
	);
	return deepFreeze(p);
}
