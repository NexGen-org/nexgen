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
const send = () =>
	fetch(`${base}/v0.1/events`, {
		method: "POST",
		headers: { ...headers, Cookie: cookie, "X-Nexgen-CSRF": csrf },
		body: JSON.stringify(event),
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
console.log(
	JSON.stringify({
		status: "ok",
		recordIds: result.controls.recordIds,
		replay: "STATE_CONFLICT",
	}),
);
