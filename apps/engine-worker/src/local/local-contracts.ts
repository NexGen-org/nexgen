// Explicit Local developer entry only. No runtime network fetch or user-supplied paths.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { AnySchema } from "ajv";
import {
	contractValidator,
	LocalRegistry,
	type RegistryDocument,
} from "../../../../packages/core/src/domain/registry.ts";
import type { ReadValidators } from "./mock-read-session.ts";

/** Read exactly the pinned Git object, never schemas supplied by a Domain or client. */
export function openPinnedSpecification() {
	if (process.env.NEXGEN_ENV !== "local") throw new Error("Local only");
	const pins = JSON.parse(readFileSync("config/contract-pins.json", "utf8"));
	const pin: unknown = pins.specification.commit;
	if (typeof pin !== "string" || !/^[a-f0-9]{40}(?![\s\S])/.test(pin))
		throw new Error("Invalid specification pin");
	const git = (args: string[]) =>
		execFileSync("git", ["-C", ".contracts/specification", ...args], {
			encoding: "utf8",
			timeout: 5000,
			maxBuffer: 1024 * 1024,
		});
	if (git(["rev-parse", "HEAD"]).trim() !== pin)
		throw new Error("Unexpected specification commit");
	return (path: string) =>
		JSON.parse(git(["show", `${pin}:specification/v0.1/${path}`]));
}

export function loadLocalReadContracts(): {
	registry: LocalRegistry;
	validators: ReadValidators;
} {
	const schema = openPinnedSpecification();
	const resource = schema("resource/schemas/resource.schema.json");
	const intent = schema("intent/schemas/intent.schema.json");
	const definition = (
		source: { $defs: Record<string, AnySchema> },
		key: string,
	) => ({
		$defs: source.$defs,
		$ref: `#/$defs/${key}`,
	});
	const registry = LocalRegistry.load(
		readFileSync("config/local-resource-registry.json"),
		contractValidator<RegistryDocument>(
			schema("domain/schemas/registry.schema.json"),
		),
	);
	const validators: ReadValidators = {
		manifest: contractValidator(schema("domain/schemas/manifest.schema.json")),
		dataSchema: contractValidator(definition(resource, "dataSchema")),
		semantics: contractValidator(definition(resource, "semantics")),
		intent: contractValidator(definition(intent, "intentDefinition")),
		query: contractValidator(definition(resource, "query")),
		get: contractValidator(definition(resource, "get")),
		queryResult: contractValidator(definition(resource, "queryResult")),
		result: contractValidator(definition(resource, "result")),
	};
	return { registry, validators };
}
