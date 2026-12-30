// Runnable Local read verification, without opening an Engine event endpoint.
import assert from "node:assert/strict";
import { loadLocalReadContracts } from "../../apps/engine-worker/src/local/local-contracts.ts";
import { LocalMockReadSession } from "../../apps/engine-worker/src/local/mock-read-session.ts";

const { registry, validators } = loadLocalReadContracts();
const domainId = "shop.example.com";
const resourceId = "products";
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const open = () =>
	LocalMockReadSession.open(() => registry, domainId, 8788, validators);
const baseQuery = {
	domainId,
	resourceId,
	filters: [{ field: "price", operator: "lte", value: 100000 }],
	sort: [{ field: "price", direction: "asc" }],
	pagination: { offset: 0, limit: 20 },
};
const session = await open();
const list = await session.query(bytes(baseQuery));
assert.deepEqual(
	list.items.map((item) => item.id),
	["record-001", "record-002"],
);
assert.deepEqual(
	list.items.map((item) => item.data.price),
	[89800, 98000],
);
assert.equal(list.page.hasMore, false);
const detail = await session.get(
	bytes({ domainId, resourceId, id: "record-001" }),
);
assert.equal(detail.data.name, "Laptop 14");
assert.equal(detail.data.stock, 10);
const empty = await session.query(
	bytes({
		...baseQuery,
		filters: [{ field: "price", operator: "lte", value: 1 }],
	}),
);
assert.deepEqual(empty.items, []);
assert.equal(session.reads, 3);
const denied = await open();
await assert.rejects(
	denied.query(
		bytes({
			...baseQuery,
			filters: [{ field: "price", operator: "lte", value: false }],
		}),
	),
	/QUERY_INVALID/,
);
assert.equal(denied.reads, 0);
await assert.rejects(
	denied.get(bytes({ domainId, resourceId, id: "record-001" })),
	/OPERATION_NOT_ALLOWED/,
);
assert.equal(denied.reads, 0);
console.log(
	JSON.stringify(
		{
			status: "ok",
			list: list.items,
			detail: detail.data,
			empty: empty.items,
			deniedReads: denied.reads,
		},
		null,
		2,
	),
);
