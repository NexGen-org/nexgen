import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";

const load = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const upstream = ".contracts/a2ui/";
const golden = load(
	".contracts/specification/specification/v0.1/integration/fixtures/golden-commerce.json",
);
const wire = load(`${upstream}specification/v1_0/json/agent_to_renderer.json`);
const common = load(`${upstream}specification/v1_0/json/common_types.json`);
export const catalog = load(`${upstream}catalogs/basic/v1/catalog.json`);
export const goldenSurface = golden.expectedResponse.surface;
const ajv = new Ajv2020({ strict: false, validateFormats: false });
ajv.addSchema(common);
ajv.addSchema({
	...common,
	$id: new URL("common_types.json", catalog.$id).href,
});
ajv.addSchema(catalog);
export const validateWire = ajv.compile(wire);
export function validateCatalogComponent(c: { component: string }) {
	const validate = ajv.compile({
		$ref: `${catalog.$id}#/components/${c.component}`,
	});
	return { valid: validate(c), errors: validate.errors };
}
