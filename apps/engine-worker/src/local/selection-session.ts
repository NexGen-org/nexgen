// One request, sequential fresh GETs; no reuse of list values.
import { createHash, randomUUID } from "node:crypto";
import {
	type BrowseValidators,
	bytes,
	type DefaultIntent,
	typedEqual,
} from "../../../../packages/core/src/browse/default-browse.ts";
import {
	compileSelection,
	generateSelectionPresentation,
	type Navigation,
	navigationProposal,
	resolveSelection,
	validateSelectedRecord,
	validateSelectionPlan,
	validateSelectionPresentation,
	validateSelectionResult,
} from "../../../../packages/core/src/browse/selection.ts";
import { requireDomain } from "../../../../packages/core/src/domain/registry.ts";
import type { ResourceResult } from "../../../../packages/core/src/domain/resource.ts";
import type { SurfaceChecks } from "./browse-contracts.ts";
import { buildBrowseSurface, validateBrowseSurface } from "./browse-surface.ts";
import { assertLocalSelection } from "./list-policy.ts";
import type { LocalMockReadSession } from "./mock-read-session.ts";

const digest = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
export async function runSelection(
	session: LocalMockReadSession,
	v: BrowseValidators,
	surfaceChecks: SurfaceChecks,
	prior: DefaultIntent,
	visible: readonly string[],
	nav: Navigation,
	id: () => string = () => randomUUID(),
) {
	requireDomain(session.reads === 0, "OPERATION_NOT_ALLOWED");
	const m = session.context,
		policyRevision = "local-browse-read-001";
	requireDomain(
		prior.context.registryRevision === m.registryRevision &&
			prior.context.manifestRevision === m.manifest.revision &&
			prior.context.snapshotDigest === session.snapshotDigest &&
			prior.context.policyRevision === policyRevision,
		"CONTEXT_CHANGED",
	);
	const p = navigationProposal(prior, visible, nav);
	assertLocalSelection(m, p.resourceId, p.intentId);
	const intent = resolveSelection(
		p,
		m,
		session.snapshotDigest,
		id(),
		policyRevision,
		v,
	);
	requireDomain(typedEqual(prior.context, intent.context), "CONTEXT_CHANGED");
	const plan = validateSelectionPlan(
		bytes(compileSelection(intent)),
		intent,
		m,
		session.snapshotDigest,
		policyRevision,
		{ executionId: id(), planId: id(), budgetId: id() },
		digest,
		v,
	);
	const results: {
		operationId: string;
		type: "resource.get";
		response: ResourceResult;
	}[] = [];
	for (const op of plan.operations) {
		session.checkCurrent();
		const response = await session.get(bytes(op.request));
		results.push({
			operationId: op.id,
			type: op.type,
			response: validateSelectedRecord(response, op.request, intent, m, v),
		});
	}
	const result = validateSelectionResult(
		{ executionId: plan.executionId, planId: plan.planId, results },
		plan,
		intent,
		m,
		session.snapshotDigest,
		policyRevision,
		digest,
		v,
	);
	const ids = { presentationId: id(), dataId: id() };
	const presentation = validateSelectionPresentation(
		generateSelectionPresentation(result, plan, intent, m, ids),
		result,
		plan,
		intent,
		m,
		ids,
		v,
	);
	const surfaceId = id(),
		surface = validateBrowseSurface(
			buildBrowseSurface(presentation, surfaceId),
			presentation,
			surfaceId,
			surfaceChecks,
		);
	session.checkCurrent();
	requireDomain(
		Number(session.reads) === intent.recordIds.length,
		"OPERATION_NOT_ALLOWED",
	);
	return { intent, plan, result, presentation, surface };
}
