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

// Compile exactly the narrowed Event surface root and its shared ID definition.
// Other Event roots depend on other contracts; this check has no remote resolver.
const event = load(
	".contracts/specification/specification/v0.1/event/schemas/event.schema.json",
);
export const validateNarrowSurface = ajv.compile({
	$defs: { surface: event.$defs.surface, componentId: event.$defs.componentId },
	$ref: "#/$defs/surface",
});

type Component = {
	id: string;
	component: string;
	children?: string[];
	child?: string;
	text?: { "@path": string };
};
type StaticSurface = {
	createSurface: {
		components: Component[];
		dataModel: { slots: Record<string, string> };
	};
};
/** Offline graph/slot probe only, not production authorization or semantic validator. */
export function exactGraphSlots(surface: StaticSurface): boolean {
	const {
		components,
		dataModel: { slots },
	} = surface.createSurface;
	const byId = new Map(components.map((c) => [c.id, c]));
	if (byId.size !== components.length || !byId.has("root")) return false;
	const visited = new Set<string>();
	const usedSlots = new Set<string>();
	const pending = ["root"];
	while (pending.length) {
		const id = pending.pop();
		if (id === undefined || visited.has(id)) return false;
		const c = byId.get(id);
		if (!c) return false;
		visited.add(id);
		if (c.component === "Text") {
			const m = /^\/slots\/(s[0-9]{1,6})(?![\s\S])/.exec(
				c.text?.["@path"] ?? "",
			);
			if (!m || !Object.hasOwn(slots, m[1]) || usedSlots.has(m[1]))
				return false;
			usedSlots.add(m[1]);
		} else if (c.component === "Card" && c.child) pending.push(c.child);
		else if ((c.component === "Column" || c.component === "Row") && c.children)
			pending.push(...c.children);
		else return false;
	}
	return (
		visited.size === byId.size && usedSlots.size === Object.keys(slots).length
	);
}
