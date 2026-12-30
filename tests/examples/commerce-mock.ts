// Independent synthetic REST test participant. Never serves actual business data.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

// Only the declaration is taken from the approved fixture; results are computed
// independently from this separate synthetic dataset, not from expected outputs.
const manifest = JSON.parse(
	readFileSync(
		".contracts/specification/specification/v0.1/intent/fixtures/commerce.json",
		"utf8",
	),
).manifest;
const rows = [
	{
		id: "record-003",
		revision: "d3",
		data: { name: "Workstation", price: 120000, stock: 2 },
	},
	{
		id: "record-002",
		revision: "d2",
		data: { name: "Laptop 15", price: 98000, stock: 5 },
	},
	{
		id: "record-001",
		revision: "d1",
		data: { name: "Laptop 14", price: 89800, stock: 10 },
	},
];
const header = {
	specVersion: "0.1.0",
	domainId: "shop.example.com",
	resourceId: "products",
	type: "product",
	manifestRevision: manifest.revision,
	schemaId: "product",
	schemaVersion: "0.1.0",
	semanticsId: "product",
	semanticRevision: manifest.semantics.product.revision,
	visibility: "public",
};
const keys = (obj: object, expected: string[]) =>
	Object.keys(obj).sort().join("|") === expected.sort().join("|");
const server = createServer((req, res) => {
	const send = (status: number, body: unknown) => {
		res.writeHead(status, {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		});
		res.end(JSON.stringify(body));
	};
	if (req.method !== "GET") return send(405, {});
	if (Buffer.byteLength(`https://shop.example.com${req.url ?? ""}`) > 8192)
		return send(414, {});
	const url = new URL(req.url ?? "/", "http://mock.invalid");
	if (url.pathname === "/.well-known/nexgen.json" && !url.search)
		return send(200, manifest);
	if (url.pathname === "/nexgen/products") {
		try {
			const params = [...url.searchParams];
			if (params.length !== 1 || params[0][0] !== "q") return send(400, {});
			const raw = params[0][1];
			const q = JSON.parse(raw);
			if (
				JSON.stringify(q) !== raw ||
				!keys(q, ["filters", "sort", "pagination"]) ||
				!Array.isArray(q.filters) ||
				!Array.isArray(q.sort) ||
				q.filters.length > 10 ||
				q.sort.length > 2
			)
				return send(400, {});
			const { limit, offset, collectionRevision } = q.pagination;
			if (
				!keys(
					q.pagination,
					offset === 0
						? ["limit", "offset"]
						: ["limit", "offset", "collectionRevision"],
				) ||
				!Number.isSafeInteger(limit) ||
				limit < 1 ||
				limit > 50 ||
				!Number.isSafeInteger(offset) ||
				offset < 0 ||
				offset > 10000
			)
				return send(400, {});
			if (offset > 0 && collectionRevision !== "collection-001")
				return send(409, {});
			if (
				new Set(
					q.filters.map(
						(f: { field: string; operator: string; value: unknown }) =>
							JSON.stringify([f.field, f.operator, f.value]),
					),
				).size !== q.filters.length
			)
				return send(400, {});
			for (const f of q.filters) {
				if (!keys(f, ["field", "operator", "value"])) return send(400, {});
				const v = f.value;
				if (f.field === "name") {
					if (
						!["contains", "eq"].includes(f.operator) ||
						typeof v !== "string" ||
						[...v].length > 200 ||
						(f.operator === "contains" && !v.length)
					)
						return send(400, {});
				} else if (f.field === "price" || f.field === "stock") {
					if (
						!(f.field === "price" ? ["eq", "lte", "gte"] : ["gte"]).includes(
							f.operator,
						) ||
						!Number.isSafeInteger(v) ||
						v < 0
					)
						return send(400, {});
				} else return send(400, {});
			}
			if (
				new Set(q.sort.map((s: { field: string }) => s.field)).size !==
					q.sort.length ||
				q.sort.some(
					(s: { field: string; direction: string }) =>
						!keys(s, ["field", "direction"]) ||
						!["price", "stock"].includes(s.field) ||
						!["asc", "desc"].includes(s.direction),
				)
			)
				return send(400, {});
			const items = rows
				.filter((r) =>
					q.filters.every(
						(f: {
							field: keyof typeof r.data;
							operator: string;
							value: string | number;
						}) => {
							const v = r.data[f.field];
							switch (f.operator) {
								case "eq":
									return v === f.value;
								case "contains":
									return (
										typeof v === "string" &&
										typeof f.value === "string" &&
										v.includes(f.value)
									);
								case "lte":
									return (
										typeof v === "number" &&
										typeof f.value === "number" &&
										v <= f.value
									);
								case "gte":
									return (
										typeof v === "number" &&
										typeof f.value === "number" &&
										v >= f.value
									);
								default:
									return false;
							}
						},
					),
				)
				.sort((a, b) => {
					for (const s of q.sort as {
						field: "price" | "stock";
						direction: "asc" | "desc";
					}[]) {
						const d = a.data[s.field] - b.data[s.field];
						if (d !== 0) return s.direction === "asc" ? d : -d;
					}
					return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
				});
			return send(200, {
				...header,
				collectionRevision: "collection-001",
				items: items.slice(offset, offset + limit),
				page: { limit, offset, hasMore: offset + limit < items.length },
			});
		} catch {
			return send(400, {});
		}
	}
	if (
		/^\/nexgen\/products\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}(?![\s\S])/.test(
			url.pathname,
		) &&
		!url.search
	) {
		const r = rows.find((r) => `/nexgen/products/${r.id}` === url.pathname);
		return r ? send(200, { ...header, ...r }) : send(404, {});
	}
	return send(404, {});
});
// The subprocess tests use an ephemeral port; the explicit Compose participant
// uses a fixed loopback port in dev's network namespace, never 0.0.0.0.
const args = process.argv.slice(2);
const composeMode = args.length === 1 && args[0] === "--compose";
if (args.length && (!composeMode || process.env.NEXGEN_ENV !== "local"))
	throw new Error("Invalid mock mode");
server.listen(composeMode ? 8788 : 0, "127.0.0.1", () => {
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("Mock listen failed");
	process.stdout.write(`${address.port}\n`);
});
