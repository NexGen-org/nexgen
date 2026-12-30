// Explicit developer-only request-local vertical slice. Not the public Event entry.
import { createHash, randomUUID } from "node:crypto";
import {
	bytes,
	compileDefault,
	generatePresentation,
	resolveDefault,
	validateDefaultPlan,
	validateDefaultResult,
	validatePresentation,
	type BrowseValidators,
} from "../../../../packages/core/src/browse/default-browse.ts";
import { requireDomain } from "../../../../packages/core/src/domain/registry.ts";
import type { LocalMockReadSession } from "./mock-read-session.ts";
import { buildBrowseSurface, validateBrowseSurface } from "./browse-surface.ts";
import type { SurfaceChecks } from "./browse-contracts.ts";
const digest = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
export async function runDefaultBrowse(
	session: LocalMockReadSession,
	v: BrowseValidators,
	surfaceChecks: SurfaceChecks,
	id: () => string = () => randomUUID(),
) {
	requireDomain(session.reads === 0, "OPERATION_NOT_ALLOWED");
	const m = session.context,
		policyRevision = "local-browse-read-001";
	const intent = resolveDefault(
		m,
		session.snapshotDigest,
		id(),
		policyRevision,
		v,
	);
	const candidate = compileDefault(intent, m);
	const plan = validateDefaultPlan(
		bytes(candidate),
		intent,
		m,
		session.snapshotDigest,
		policyRevision,
		{ executionId: id(), planId: id(), budgetId: id() },
		digest,
		v,
	);
	session.checkCurrent();
	const response = await session.query(bytes(plan.operations[0].request));
	const result = validateDefaultResult(
		{
			executionId: plan.executionId,
			planId: plan.planId,
			results: [
				{
					operationId: plan.operations[0].id,
					type: "resource.query",
					response,
				},
			],
		},
		plan,
		intent,
		session.context,
		session.snapshotDigest,
		policyRevision,
		digest,
		v,
	);
	const ids = { presentationId: id(), dataId: id() };
	const presentation = validatePresentation(
		generatePresentation(result, plan, intent, m, ids),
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
	requireDomain(Number(session.reads) === 1, "OPERATION_NOT_ALLOWED");
	return { intent, plan, result, presentation, surface };
}
