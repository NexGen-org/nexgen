import { Ajv2020 } from "ajv/dist/2020.js";
import type { SchemaObject } from "ajv";
export interface EventChecks {
	event: (value: unknown) => boolean;
	response: (value: unknown) => boolean;
	problem: (value: unknown) => boolean;
}
export function compileEventChecks(
	schema: (path: string) => SchemaObject,
): EventChecks {
	const ajv = new Ajv2020({
		strict: false,
		validateFormats: false,
		ownProperties: true,
	});
	for (const kind of ["resource", "intent", "presentation", "event"]) {
		ajv.addSchema({
			...schema(`${kind}/schemas/${kind}.schema.json`),
			$id: `urn:nexgen:${kind}:0.1.0`,
		});
	}
	return {
		event: ajv.compile({ $ref: "urn:nexgen:event:0.1.0#/$defs/event" }),
		response: ajv.compile({ $ref: "urn:nexgen:event:0.1.0#/$defs/response" }),
		problem: ajv.compile({ $ref: "urn:nexgen:event:0.1.0#/$defs/problem" }),
	};
}
export interface ErrorMapping {
	public: Record<
		string,
		{ type: string; title: string; status: number; recovery: string }
	>;
	internalToPublic: Record<string, string>;
	unknown: string;
}
