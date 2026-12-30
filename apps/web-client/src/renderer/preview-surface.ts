// Narrow client-side guard for the M1-03 developer snapshot (not a public Event validator).
// All components/slots must form exactly one reachable tree of Column and Text only.
export function safePreviewSurface(value: unknown): boolean {
	const object = (v: unknown): v is Record<string, unknown> =>
		typeof v === "object" && v !== null && !Array.isArray(v);
	const keys = (v: Record<string, unknown>, list: string[]) =>
		Object.keys(v).length === list.length &&
		list.every((k) => Object.hasOwn(v, k));
	if (
		!object(value) ||
		!keys(value, ["version", "createSurface"]) ||
		value.version !== "1.0" ||
		!object(value.createSurface)
	)
		return false;
	const s = value.createSurface;
	if (
		!keys(s, ["surfaceId", "catalogId", "components", "dataModel"]) ||
		typeof s.surfaceId !== "string" ||
		!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}(?![\s\S])/.test(s.surfaceId) ||
		s.catalogId !==
			"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" ||
		!Array.isArray(s.components) ||
		!s.components.length ||
		s.components.length > 4096 ||
		!object(s.dataModel) ||
		!keys(s.dataModel, ["slots"]) ||
		!object(s.dataModel.slots)
	)
		return false;
	const slots = s.dataModel.slots;
	if (
		Object.keys(slots).length > 4096 ||
		Object.entries(slots).some(
			([k, v]) =>
				!/^s[0-9]{1,6}(?![\s\S])/.test(k) ||
				typeof v !== "string" ||
				new TextEncoder().encode(v).length > 16384,
		)
	)
		return false;
	const byId = new Map<string, Record<string, unknown>>();
	for (const c of s.components) {
		if (
			!object(c) ||
			typeof c.id !== "string" ||
			!/^[A-Za-z_][A-Za-z0-9_]{0,127}(?![\s\S])/.test(c.id) ||
			byId.has(c.id)
		)
			return false;
		if (c.component === "Column") {
			if (
				!keys(c, ["id", "component", "children"]) ||
				!Array.isArray(c.children) ||
				!c.children.length ||
				c.children.length > 4096 ||
				c.children.some((x) => typeof x !== "string")
			)
				return false;
		} else if (c.component === "Text") {
			if (
				!keys(c, ["id", "component", "text"]) ||
				!object(c.text) ||
				!keys(c.text, ["@path"]) ||
				typeof c.text["@path"] !== "string" ||
				!/^\/slots\/s[0-9]{1,6}(?![\s\S])/.test(c.text["@path"])
			)
				return false;
		} else return false;
		byId.set(c.id, c);
	}
	if (byId.get("root")?.component !== "Column") return false;
	const visited = new Set<string>(),
		used = new Set<string>();
	const visit = (id: string, depth: number): boolean => {
		const c = byId.get(id);
		if (!c || depth > 16 || visited.has(id)) return false;
		visited.add(id);
		if (c.component === "Column")
			return (c.children as string[]).every((child) => visit(child, depth + 1));
		const k = (c.text as { "@path": string })["@path"].slice(7);
		if (used.has(k) || !Object.hasOwn(slots, k)) return false;
		used.add(k);
		return true;
	};
	return (
		visit("root", 0) &&
		visited.size === byId.size &&
		used.size === Object.keys(slots).length
	);
}
