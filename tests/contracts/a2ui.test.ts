import { describe, expect, it } from "vitest";
import {
	catalog,
	goldenSurface,
	validateCatalogComponent,
	validateWire,
} from "./a2ui-fixture.ts";

describe("upstream 1.0 compatibility investigation (not the acceptance gate)", () => {
	it("recognizes known mismatch and tests a hypothetical ID-only migration", () => {
		expect(goldenSurface.createSurface.catalogId).toBe(catalog.catalogId);
		expect(validateWire(goldenSurface)).toBe(false);
		expect(
			validateWire.errors?.some(
				(e) => e.keyword === "pattern" && e.instancePath.endsWith("/id"),
			),
		).toBe(true);
		// Diagnostic only: never silently transform the official Golden or runtime surface.
		const probe = structuredClone(goldenSurface);
		for (const component of probe.createSurface.components) {
			component.id = component.id.replaceAll("-", "_");
			if (Array.isArray(component.children))
				component.children = component.children.map((id: string) =>
					id.replaceAll("-", "_"),
				);
		}
		expect(validateWire(probe), JSON.stringify(validateWire.errors)).toBe(true);
		for (const component of probe.createSurface.components) {
			const r = validateCatalogComponent(component);
			expect(r.valid, JSON.stringify(r.errors)).toBe(true);
		}
		expect(validateWire({ ...probe, version: "0.9" })).toBe(false);
	});
});
