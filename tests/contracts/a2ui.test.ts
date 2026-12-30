import { describe, expect, it } from "vitest";
import {
	catalog,
	exactGraphSlots,
	goldenSurface,
	validateCatalogComponent,
	validateNarrowSurface,
	validateWire,
} from "./a2ui-fixture.ts";

describe("upstream 1.0 compatibility regression", () => {
	it("validates unchanged corrected Golden against narrowed, upstream and catalog schemas", () => {
		expect(goldenSurface.createSurface.catalogId).toBe(catalog.catalogId);
		expect(
			validateNarrowSurface(goldenSurface),
			JSON.stringify(validateNarrowSurface.errors),
		).toBe(true);
		expect(
			validateWire(goldenSurface),
			JSON.stringify(validateWire.errors),
		).toBe(true);
		for (const component of goldenSurface.createSurface.components) {
			const r = validateCatalogComponent(component);
			expect(r.valid, JSON.stringify(r.errors)).toBe(true);
		}
		expect(exactGraphSlots(goldenSurface)).toBe(true);
		expect(validateWire({ ...goldenSurface, version: "0.9" })).toBe(false);
	});

	it.each([
		"text-001",
		"field.001",
		"1text",
		"é",
		"text\n",
		"text\r",
		"text\x00",
		"text\u2028",
		"a".repeat(129),
		"",
	])("rejects invalid component IDs and child references", (bad) => {
		const probe = structuredClone(goldenSurface);
		probe.createSurface.components[1].id = bad;
		expect(validateNarrowSurface(probe)).toBe(false);
		// Child reference sites must independently reject the same malformed tokens.
		probe.createSurface.components[1].id =
			goldenSurface.createSurface.components[1].id;
		probe.createSurface.components[0].children[0] = bad;
		expect(validateNarrowSurface(probe)).toBe(false);
		for (const component of [
			{ id: "root", component: "Row", children: [bad] },
			{ id: "root", component: "Card", child: bad },
		]) {
			const refProbe = structuredClone(goldenSurface);
			refProbe.createSurface.components[0] = component;
			expect(validateNarrowSurface(refProbe)).toBe(false);
		}
	});

	it("rejects duplicate IDs, missing references, cycles, orphan components and reused slots", () => {
		for (const mutate of [
			(s: typeof goldenSurface) => {
				s.createSurface.components[2].id = s.createSurface.components[1].id;
			},
			(s: typeof goldenSurface) => {
				s.createSurface.components[0].children[0] = "missing";
			},
			(s: typeof goldenSurface) => {
				s.createSurface.components[0].children[0] = "root";
			},
			(s: typeof goldenSurface) => {
				s.createSurface.components[0].children.pop();
			},
			(s: typeof goldenSurface) => {
				s.createSurface.components[2].text = s.createSurface.components[1].text;
			},
		]) {
			const probe = structuredClone(goldenSurface);
			mutate(probe);
			expect(exactGraphSlots(probe)).toBe(false);
		}
	});
});
