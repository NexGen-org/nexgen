import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { LOCAL_READ_PROFILE } from "../../packages/core/src/event/profile.ts";

const origin = "http://localhost:4173";
const base = "http://127.0.0.1:8789";
const headers = { Origin: origin, "Content-Type": "application/json" };
const session = await fetch(`${base}/v0.1/session`, {
	method: "POST",
	headers,
	body: "{}",
});
assert.equal(session.status, 200);
const cookie = session.headers.get("set-cookie")?.split(";")[0];
assert.ok(cookie);
const { csrf } = await session.json();
const token = () => randomBytes(24).toString("base64url");
const event = {
	specVersion: "0.1.0",
	eventVersion: "0.1.0",
	clientProfile: LOCAL_READ_PROFILE,
	eventId: token(),
	type: "intent.default",
	binding: { kind: "start", viewId: token() },
	payload: { kind: "default", domainId: "shop.example.com" },
};
const send = (body: unknown = event) =>
	fetch(`${base}/v0.1/events`, {
		method: "POST",
		headers: { ...headers, Cookie: cookie, "X-Nexgen-CSRF": csrf },
		body: JSON.stringify(body),
	});
const response = await send();
assert.equal(response.status, 200);
const result = await response.json();
assert.equal(result.eventId, event.eventId);
assert.deepEqual(result.controls.recordIds, [
	"record-001",
	"record-002",
	"record-003",
]);
assert.ok(
	Object.values(result.surface.createSurface.dataModel.slots).includes(
		"商品名: Workstation",
	),
);
const replay = await send();
assert.equal(replay.status, 409);
assert.equal((await replay.json()).code, "STATE_CONFLICT");
const active = (out: typeof result) => ({
	kind: "active",
	stateRef: out.state.stateRef,
	baseRevision: out.state.revision,
	presentationId: out.presentationId,
});
const proposal = {
	domainId: "shop.example.com",
	resourceId: "products",
	intentId: "search",
	goal: "search",
	recordIds: [],
	constraints: [
		{
			field: "price",
			operator: "lte",
			value: 100000,
			semantic: { kind: "money", currency: "JPY", scale: 0, basis: "one-time" },
		},
	],
	requirements: { sort: [] },
	preferences: { sort: [{ field: "price", direction: "asc" }] },
};
const search = await send({
	...event,
	eventId: token(),
	type: "intent.submit",
	binding: active(result),
	payload: { kind: "structured", proposal },
});
assert.equal(search.status, 200);
const filtered = await search.json();
assert.deepEqual(filtered.controls.recordIds, ["record-001", "record-002"]);
assert.deepEqual(filtered.intent, proposal);
const edit = await send({
	...event,
	eventId: token(),
	type: "intent.update",
	binding: active(filtered),
	payload: {
		baseRevision: filtered.intentRevision,
		change: {
			op: "replace-preferred-sort",
			before: proposal.preferences.sort,
			after: [{ field: "price", direction: "desc" }],
		},
	},
});
assert.equal(edit.status, 200);
const sorted = await edit.json();
assert.deepEqual(sorted.controls.recordIds, ["record-002", "record-001"]);
assert.deepEqual(sorted.intent.constraints, proposal.constraints);
console.log(
	JSON.stringify({
		status: "ok",
		recordIds: result.controls.recordIds,
		searchRecordIds: filtered.controls.recordIds,
		sortedRecordIds: sorted.controls.recordIds,
		replay: "STATE_CONFLICT",
	}),
);
