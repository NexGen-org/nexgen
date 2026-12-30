import { describe, expect, it } from "vitest";
import { app } from "../../apps/engine-worker/src/local/app.ts";
import {
	exactSafeInteger,
	parseBoundedIntegerJson,
} from "../../packages/core/src/bounded-integer-json.ts";
import { ReservationGate } from "../../packages/core/src/reservation-gate.ts";

const parse = (s: string) =>
	parseBoundedIntegerJson(new TextEncoder().encode(s));
describe("bounded integral JSON probe", () => {
	it.each([
		["1.0", 1],
		["100e-2", 1],
		["-0", 0],
		["9007199254740991", 9007199254740991],
		["1e+2", 100],
	] as const)("normalizes %s", (token, value) =>
		expect(exactSafeInteger(token)).toBe(value),
	);
	it.each([
		"9007199254740991.1",
		"9007199254740992",
		"0.00000000001",
		"1e99999999999",
		"1e-99999999999",
		"1\n",
	])("rejects %s", (value) => expect(() => exactSafeInteger(value)).toThrow());
	it("preserves integer vs boolean", () =>
		expect(parse('{"a":0,"b":false,"c":1.0,"d":true}')).toStrictEqual({
			a: 0,
			b: false,
			c: 1,
			d: true,
		}));
	it.each([
		'{"a":1,"a":1}',
		'{"a":1,"\\u0061":2}',
		'{"x":"\\ud800"}',
		`${"[".repeat(17)}0${"]".repeat(17)}`,
		`"${"a".repeat(8193)}"`,
	])("rejects malformed/over-budget JSON %s", (json) =>
		expect(() => parse(json)).toThrow(),
	);
	it.each(["/* comment */ 1", "[1,]", "01", ""])(
		"rejects non-JSON syntax %s",
		(json) => expect(() => parse(json)).toThrow(),
	);
	it("rejects invalid UTF-8", () =>
		expect(() => parseBoundedIntegerJson(Uint8Array.of(0xff))).toThrow());
});
describe("single-view reservation primitive", () => {
	it("admits only one simultaneous reservation", async () => {
		const g = new ReservationGate();
		const result = await Promise.all(
			["a", "b"].map((id) =>
				Promise.resolve().then(() => g.reserve(0, id, 0, 15)),
			),
		);
		expect(result.filter(Boolean)).toHaveLength(1);
		const accepted = result.find((r) => r !== undefined);
		if (!accepted) throw new Error("missing reservation");
		expect(g.finalize(accepted, 1)).toBe(true);
		expect(g.reserve(g.revision, "a", 2, 15)).toBeUndefined();
	});
	it("rejects late and foreign fence, marks need for resync", () => {
		const g = new ReservationGate();
		const r = g.reserve(0, "a", 0, 15);
		if (!r) throw new Error("missing reservation");
		expect(g.finalize({ ...r }, 1)).toBe(false);
		expect(g.finalize(r, 15)).toBe(false);
		expect(g.needsResync).toBe(true);
		expect(g.reserve(g.revision, "b", 16, 30)).toBeUndefined();
	});
	it("rejects reservation 513", () => {
		const g = new ReservationGate();
		for (let i = 0; i < 512; ++i) {
			const r = g.reserve(g.revision, `event-${i}`, 0, 15);
			if (!r) throw new Error("unexpected rejection");
			expect(g.finalize(r, 1)).toBe(true);
		}
		expect(g.reserve(g.revision, "event-512", 0, 15)).toBeUndefined();
	});
});
describe("Local readiness boundary", () => {
	it("has only a health route and rejects event execution", async () => {
		const health = await app.request("/healthz");
		expect(health.status).toBe(200);
		expect(health.headers.get("cache-control")).toBe("no-store");
		expect(
			(await app.request("/v0.1/events", { method: "POST", body: "{}" }))
				.status,
		).toBe(404);
	});
});
