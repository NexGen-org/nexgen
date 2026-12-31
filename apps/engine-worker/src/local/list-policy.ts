// Trusted Local mock adapter capability (not a Domain-provided permission).
import type {
	IntentDefinition,
	ValidatedManifest,
} from "../../../../packages/core/src/domain/manifest.ts";
import { requireDomain } from "../../../../packages/core/src/domain/registry.ts";

const filters: Record<string, string[]> = {
	name: ["contains", "eq"],
	price: ["eq", "lte", "gte"],
	stock: ["gte"],
};
const sorts = ["price", "stock"];
export function localReadDeclarations(
	m: ValidatedManifest,
	resourceId: string,
) {
	return m.manifest.intents.filter((d) => {
		const def = d.definition as IntentDefinition;
		return (
			resourceId === "products" &&
			d.resourceId === resourceId &&
			((d.operation === "resource.query" &&
				["browse", "search"].includes(def.goal)) ||
				(d.operation === "resource.get" &&
					["detail", "compare"].includes(def.goal))) &&
			m.executableIntentIds.includes(d.id) &&
			Object.entries(def.allowedFilters).every(
				([field, ops]) =>
					Object.hasOwn(filters, field) &&
					ops.every((op) => filters[field].includes(op)),
			) &&
			def.allowedSort.every((s) => sorts.includes(s))
		);
	});
}
export function localListDeclarations(
	m: ValidatedManifest,
	resourceId: string,
) {
	return localReadDeclarations(m, resourceId).filter(
		(d) => d.operation === "resource.query",
	);
}
export function assertLocalSelection(
	m: ValidatedManifest,
	resourceId: string,
	intentId: string,
) {
	requireDomain(
		localReadDeclarations(m, resourceId).some(
			(d) => d.id === intentId && d.operation === "resource.get",
		),
		"OPERATION_NOT_ALLOWED",
	);
}
export function assertLocalList(
	m: ValidatedManifest,
	resourceId: string,
	intentId: string,
) {
	requireDomain(
		localListDeclarations(m, resourceId).some((d) => d.id === intentId),
		"OPERATION_NOT_ALLOWED",
	);
}
