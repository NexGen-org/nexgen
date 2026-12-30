import { expect, it } from "vitest";
import {
	exactGraphSlots,
	goldenSurface,
	validateCatalogComponent,
	validateNarrowSurface,
	validateWire,
} from "../contracts/a2ui-fixture.ts";

// Mandatory gate: validate the pinned official Golden directly, without migration.
it("unchanged official Golden satisfies narrowed and pinned upstream 1.0", () => {
	expect(
		validateNarrowSurface(goldenSurface),
		JSON.stringify(validateNarrowSurface.errors),
	).toBe(true);
	expect(exactGraphSlots(goldenSurface)).toBe(true);
	expect(validateWire(goldenSurface), JSON.stringify(validateWire.errors)).toBe(
		true,
	);
	for (const component of goldenSurface.createSurface.components) {
		const r = validateCatalogComponent(component);
		expect(r.valid, JSON.stringify(r.errors)).toBe(true);
	}
});
