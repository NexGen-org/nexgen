import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { SchemaObject } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { BrowseValidators } from "../../../../packages/core/src/browse/default-browse.ts";
import { openPinnedSpecification } from "./local-contracts.ts";
import type { ReadValidators } from "./mock-read-session.ts";

export type SurfaceChecks = {
	wire: (value: unknown) => boolean;
	narrow: (value: unknown) => boolean;
	component: (value: unknown) => boolean;
};
/** Schema composition is trusted startup work, not Domain I/O or dynamic resolution. */
export function compileBrowseContracts(
	schema: (path: string) => SchemaObject,
	base: ReadValidators,
): BrowseValidators {
	const ajv = new Ajv2020({
		strict: false,
		validateFormats: false,
		ownProperties: true,
	});
	for (const kind of ["resource", "intent", "plan", "presentation"]) {
		ajv.addSchema({
			...schema(`${kind}/schemas/${kind}.schema.json`),
			$id: `urn:nexgen:${kind}:0.1.0`,
		});
	}
	return {
		resolved: ajv.compile({ $ref: "urn:nexgen:intent:0.1.0#/$defs/resolved" }),
		candidate: ajv.compile({ $ref: "urn:nexgen:plan:0.1.0#/$defs/candidate" }),
		plan: ajv.compile({ $ref: "urn:nexgen:plan:0.1.0#/$defs/validatedPlan" }),
		executionResponses: ajv.compile({
			$ref: "urn:nexgen:plan:0.1.0#/$defs/executionResponses",
		}),
		result: ajv.compile({
			$ref: "urn:nexgen:plan:0.1.0#/$defs/validatedResult",
		}),
		presentation: ajv.compile({
			$ref: "urn:nexgen:presentation:0.1.0#/$defs/presentation",
		}),
		query: base.query,
		queryResult: base.queryResult,
		get: base.get,
		getResult: base.result,
	};
}
export function compileSurfaceChecks(
	schema: (path: string) => SchemaObject,
	upstream: (path: string) => SchemaObject,
): SurfaceChecks {
	const ajv = new Ajv2020({
		strict: false,
		validateFormats: false,
		ownProperties: true,
	});
	const common = upstream("specification/v1_0/json/common_types.json");
	const wire = upstream("specification/v1_0/json/agent_to_renderer.json");
	const catalog = upstream("catalogs/basic/v1/catalog.json");
	ajv.addSchema(common);
	ajv.addSchema({
		...common,
		$id: new URL("common_types.json", catalog.$id).href,
	});
	ajv.addSchema(catalog);
	const checkWire = ajv.compile(wire);
	const event = schema("event/schemas/event.schema.json");
	const checkNarrow = ajv.compile({
		$defs: {
			surface: event.$defs.surface,
			componentId: event.$defs.componentId,
		},
		$ref: "#/$defs/surface",
	});
	const column = ajv.compile({ $ref: `${catalog.$id}#/components/Column` });
	const text = ajv.compile({ $ref: `${catalog.$id}#/components/Text` });
	return {
		wire: checkWire,
		narrow: checkNarrow,
		component: (value) => {
			const c = value as { component?: unknown };
			return c.component === "Column"
				? column(value)
				: c.component === "Text"
					? text(value)
					: false;
		},
	};
}
export function loadBrowseContracts(base: ReadValidators) {
	const schema = openPinnedSpecification();
	const pins = JSON.parse(readFileSync("config/contract-pins.json", "utf8"));
	const upstream = (path: string) => {
		const b = readFileSync(`.contracts/a2ui/${path}`);
		if (createHash("sha256").update(b).digest("hex") !== pins.a2ui.files[path])
			throw new Error("A2UI digest mismatch");
		return JSON.parse(b.toString("utf8"));
	};
	return {
		browse: compileBrowseContracts(schema, base),
		surface: compileSurfaceChecks(schema, upstream),
	};
}
