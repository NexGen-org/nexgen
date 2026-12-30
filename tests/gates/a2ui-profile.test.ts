import { expect, it } from "vitest";
import {
	goldenSurface,
	validateCatalogComponent,
	validateWire,
} from "../contracts/a2ui-fixture.ts";

// Mandatory uncompromised gate. Expected to fail until a normative profile/fixture correction is reviewed.
it("unchanged official Golden satisfies pinned upstream 1.0", () => {
	expect(validateWire(goldenSurface), JSON.stringify(validateWire.errors)).toBe(
		true,
	);
	for (const component of goldenSurface.createSurface.components) {
		const r = validateCatalogComponent(component);
		expect(r.valid, JSON.stringify(r.errors)).toBe(true);
	}
});
