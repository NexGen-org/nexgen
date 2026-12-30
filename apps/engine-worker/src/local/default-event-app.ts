// Local loopback-only, opt-in same-origin default-browse Event boundary.
// No production auth, mutation, AI, active events or automatic replay.
import { Hono } from "hono";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
	bytes,
	typedEqual,
	type BrowseValidators,
	type DefaultIntent,
} from "../../../../packages/core/src/browse/default-browse.ts";
import { parseBoundedIntegerJson } from "../../../../packages/core/src/bounded-integer-json.ts";
import {
	DomainValidationError,
	requireDomain,
} from "../../../../packages/core/src/domain/registry.ts";
import type {
	DataSchema,
	IntentDefinition,
	Semantics,
	ValidatedManifest,
} from "../../../../packages/core/src/domain/manifest.ts";
import {
	EVENT_BYTES,
	EVENT_RESPONSE_BYTES,
	LOCAL_READ_PROFILE,
	SURFACE_BYTES,
	isOpaqueId,
} from "../../../../packages/core/src/event/profile.ts";
import type { EventChecks, ErrorMapping } from "./event-contracts.ts";
import type { LocalMockReadSession } from "./mock-read-session.ts";
import { runDefaultBrowse } from "./default-browse-session.ts";
import type { SurfaceChecks } from "./browse-contracts.ts";

const cookieName = "nexgen_local_owner";
const token = () => randomBytes(24).toString("base64url");
const epoch = () => Math.floor(Date.now() / 1000);
const fail = (code: string): never => {
	throw new DomainValidationError(code);
};
const obj = (v: unknown): v is Record<string, unknown> =>
	typeof v === "object" && v !== null && !Array.isArray(v);
type View = {
	eventId: string;
	stateRef: string;
	revision: string;
	phase: "reserved" | "ready" | "failed";
	deadline: number;
	expiresAt: number;
	accepted?: {
		intent: DefaultIntent;
		presentationId: string;
		recordIds: string[];
		scope: {
			collectionRevision: string;
			offset: number;
			limit: number;
			hasMore: boolean;
			continuationAllowed: boolean;
		};
		query: {
			filters: unknown[];
			sort: unknown[];
			pagination: { offset: number; limit: number };
		};
	};
};
type Owner = {
	csrf: string;
	absolute: number;
	views: Map<string, View>;
	busy: boolean;
	window: number;
	attempts: number;
};
type Options = {
	origin: string;
	checks: EventChecks;
	mapping: ErrorMapping;
	browse: BrowseValidators;
	surface: SurfaceChecks;
	open: (domainId: string, deadline: number) => Promise<LocalMockReadSession>;
};
type DefaultEvent = {
	eventId: string;
	type: "intent.default";
	binding: { kind: "start"; viewId: string };
	payload: { kind: "default"; domainId: string };
};
type PublicIntent = {
	domainId: string;
	resourceId: string;
	intentId: string;
	goal: "browse";
	recordIds: [];
	constraints: [];
	requirements: { sort: [] };
	preferences: { sort: [] };
};

function ownerCookie(header: string | undefined): string | undefined {
	const entries = (header ?? "")
		.split(";")
		.map((s) => s.trim())
		.filter((s) => s.startsWith(`${cookieName}=`));
	if (entries.length !== 1) return;
	const value = entries[0].slice(cookieName.length + 1);
	if (isOpaqueId(value) && value.length === 32) return value;
}
function equalToken(a: string | undefined, b: string): boolean {
	if (!a || a.length !== b.length) return false;
	const x = Buffer.from(a),
		y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}
async function decode(req: Request, deadline: number): Promise<unknown> {
	const media = req.headers.get("content-type") ?? "";
	if (
		!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(media) ||
		!["", "identity"].includes(
			(req.headers.get("content-encoding") ?? "").toLowerCase(),
		)
	)
		fail("UNSUPPORTED_MEDIA_TYPE");
	const length = req.headers.get("content-length");
	if (length && (!/^\d+$/.test(length) || Number(length) > EVENT_BYTES))
		fail("PAYLOAD_TOO_LARGE");
	const reader = req.body?.getReader();
	if (!reader) return fail("INVALID_EVENT");
	const chunks: Uint8Array[] = [];
	let size = 0,
		timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const read = async () => {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				size += value.length;
				if (size > EVENT_BYTES) fail("PAYLOAD_TOO_LARGE");
				chunks.push(value);
			}
			const result = new Uint8Array(size);
			let offset = 0;
			for (const chunk of chunks) {
				result.set(chunk, offset);
				offset += chunk.length;
			}
			try {
				return parseBoundedIntegerJson(result, {
					bytes: EVENT_BYTES,
					depth: 16,
					nodes: 20000,
					stringBytes: 8192,
				});
			} catch {
				return fail("INVALID_EVENT");
			}
		};
		return await Promise.race([
			read(),
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() => reject(new DomainValidationError("SERVICE_UNAVAILABLE")),
					Math.max(0, deadline - performance.now()),
				);
			}),
		]);
	} finally {
		if (timer) clearTimeout(timer);
		void reader.cancel().catch(() => {});
	}
}
function intentProjection(i: DefaultIntent): PublicIntent {
	return {
		domainId: i.domainId,
		resourceId: i.resourceId,
		intentId: i.intentId,
		goal: i.goal,
		recordIds: [],
		constraints: [],
		requirements: { sort: [] },
		preferences: { sort: [] },
	};
}
// This endpoint authorizes only the declared default browse; no search/detail/compare
// or explicit sorting is exposed until those events have real validated handlers.
function interactionProjection(m: ValidatedManifest, i: DefaultIntent) {
	const r = m.manifest.resources.find((x) => x.id === i.resourceId);
	const declaration = m.manifest.intents.find(
		(x) => x.id === i.intentId && x.resourceId === i.resourceId,
	);
	requireDomain(
		r && declaration && m.executableIntentIds.includes(declaration.id),
		"OPERATION_NOT_ALLOWED",
	);
	const schema = m.manifest.schemas[r.schemaId].definition as DataSchema;
	const sem = m.manifest.semantics[r.semanticsId].definition as Semantics;
	const fields = Object.fromEntries(
		Object.entries(schema.properties).map(([id, dataSchema]) => [
			id,
			{ dataSchema, semantic: sem.fields[id] },
		]),
	);
	const d = declaration.definition as IntentDefinition;
	requireDomain(d.goal === "browse", "OPERATION_NOT_ALLOWED");
	return {
		domainId: i.domainId,
		resourceId: i.resourceId,
		fields,
		intents: [
			{
				intentId: i.intentId,
				goal: d.goal,
				label: d.label,
				filterable: {},
				sortable: [],
			},
		],
	};
}
function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
			...extra,
		},
	});
}
export function createDefaultEventApp(opts: Options) {
	// Exactly one explicitly configured local origin. The process itself never binds the bridge.
	requireDomain(
		["http://localhost:4173", "http://127.0.0.1:4173"].includes(opts.origin),
		"OPERATION_NOT_ALLOWED",
	);
	const owners = new Map<string, Owner>();
	let inflight = 0,
		bootWindow = 0,
		bootAttempts = 0;
	function cleanup() {
		const now = epoch();
		for (const [id, o] of owners) {
			if (o.absolute <= now && !o.busy) {
				owners.delete(id);
				continue;
			}
			for (const v of o.views.values()) {
				if (
					v.expiresAt <= now ||
					(v.phase === "reserved" && performance.now() >= v.deadline)
				) {
					v.phase = "failed";
					delete v.accepted;
				}
			}
		}
	}
	const problem = (internal: unknown, requestId: string, eventId?: string) => {
		const code =
			internal instanceof DomainValidationError
				? internal.message
				: "INTERNAL_ERROR";
		const mapped = Object.hasOwn(opts.mapping.public, code)
			? code
			: Object.hasOwn(opts.mapping.internalToPublic, code)
				? opts.mapping.internalToPublic[code]
				: opts.mapping.unknown;
		const publicEntry = opts.mapping.public[mapped];
		const payload = {
			...publicEntry,
			code: mapped,
			requestId,
			...(eventId && isOpaqueId(eventId) ? { eventId } : {}),
		};
		if (!opts.checks.problem(payload))
			throw new Error("Pinned problem mapping mismatch");
		return json(payload, publicEntry.status, {
			"Content-Type": "application/problem+json",
		});
	};
	const originCheck = (req: Request) => {
		if (req.headers.get("origin") !== opts.origin || new URL(req.url).search)
			fail("OPERATION_NOT_ALLOWED");
	};
	const app = new Hono();
	app.get("/healthz", () =>
		json({ status: "ok", environment: "local", phase: "M1-03-default-events" }),
	);
	app.post("/v0.1/session", async (c) => {
		const requestId = randomUUID(),
			deadline = performance.now() + 15000;
		try {
			originCheck(c.req.raw);
			const body = await decode(c.req.raw, deadline);
			if (!obj(body) || Object.keys(body).length) fail("INVALID_EVENT");
			cleanup();
			const now = epoch(),
				old = ownerCookie(c.req.header("cookie")),
				prior = old ? owners.get(old) : undefined;
			if (prior && prior.absolute > now) return json({ csrf: prior.csrf });
			if (bootWindow + 60 <= now) {
				bootWindow = now;
				bootAttempts = 0;
			}
			if (++bootAttempts > 32 || owners.size >= 32) fail("RATE_LIMIT_EXCEEDED");
			const id = token(),
				csrf = token();
			owners.set(id, {
				csrf,
				absolute: now + 3600,
				views: new Map(),
				busy: false,
				window: now,
				attempts: 0,
			});
			return json({ csrf }, 200, {
				"Set-Cookie": `${cookieName}=${id}; Path=/v0.1; HttpOnly; SameSite=Strict; Max-Age=3600`,
			});
		} catch (e) {
			return problem(e, requestId);
		}
	});
	app.post("/v0.1/events", async (c) => {
		const deadline = performance.now() + 15000,
			requestId = randomUUID();
		let eventId: string | undefined;
		let owner: Owner | undefined, view: View | undefined;
		try {
			originCheck(c.req.raw);
			const raw = await decode(c.req.raw, deadline);
			if (obj(raw) && isOpaqueId(raw.eventId)) eventId = raw.eventId;
			if (!opts.checks.event(raw)) {
				if (
					obj(raw) &&
					obj(raw.clientProfile) &&
					Object.keys(raw.clientProfile).length ===
						Object.keys(LOCAL_READ_PROFILE).length &&
					Object.keys(LOCAL_READ_PROFILE).every(
						(k) =>
							typeof (raw.clientProfile as Record<string, unknown>)[k] ===
							"string",
					) &&
					opts.checks.event({ ...raw, clientProfile: LOCAL_READ_PROFILE })
				)
					fail("PROFILE_INCOMPATIBLE");
				fail("INVALID_EVENT");
			}
			cleanup();
			const id = ownerCookie(c.req.header("cookie"));
			const o = id ? owners.get(id) : undefined;
			if (!o || o.absolute <= epoch()) return fail("STATE_EXPIRED");
			if (!equalToken(c.req.header("x-nexgen-csrf"), o.csrf))
				fail("OPERATION_NOT_ALLOWED");
			// All non-default events are well-formed but not yet enabled. No state or I/O.
			const e = raw as DefaultEvent;
			if (e.type !== "intent.default") fail("OPERATION_NOT_ALLOWED");
			if (e.payload.domainId !== "shop.example.com")
				fail("OPERATION_NOT_ALLOWED");
			if (
				o.views.has(e.binding.viewId) ||
				[...o.views.values()].some((v) => v.eventId === e.eventId)
			)
				fail("STATE_CONFLICT");
			if (o.views.size >= 32) fail("RESTART_REQUIRED");
			if (o.window + 60 <= epoch()) {
				o.window = epoch();
				o.attempts = 0;
			}
			if (++o.attempts > 16 || inflight >= 4) fail("RATE_LIMIT_EXCEEDED");
			if (o.busy) fail("STATE_CONFLICT");
			if (performance.now() >= deadline) fail("EXECUTION_BUDGET_EXCEEDED");
			// Synchronous reservation before the first await/Manifest request. Tombstone remains on failure.
			owner = o;
			view = {
				eventId: e.eventId,
				stateRef: token(),
				revision: randomUUID(),
				phase: "reserved",
				deadline,
				expiresAt: Math.min(epoch() + 900, o.absolute),
			};
			o.views.set(e.binding.viewId, view);
			o.busy = true;
			inflight++;
			const session = await opts.open(e.payload.domainId, deadline);
			const r = await runDefaultBrowse(session, opts.browse, opts.surface);
			const m = session.context,
				intent = intentProjection(r.intent),
				interaction = interactionProjection(m, r.intent);
			const controls = {
				recordIds: r.result.records.map((x) => x.id),
				navigation: [],
				continuationAllowed: r.result.scope.continuationAllowed,
			};
			const state = {
				stateRef: view.stateRef,
				revision: view.revision,
				expiresAt: Math.min(epoch() + 900, o.absolute),
			};
			const surface = r.surface;
			const envelope = {
				specVersion: "0.1.0",
				eventVersion: "0.1.0",
				eventId: e.eventId,
				requestId,
				state,
				clientProfile: LOCAL_READ_PROFILE,
				outcome: "presentation",
				presentationId: r.presentation.ir.id,
				intentRevision: r.intent.revision,
				intent,
				controls,
				surface,
				interaction,
			};
			requireDomain(
				opts.checks.response(envelope) &&
					typedEqual(envelope.intent, intentProjection(r.intent)) &&
					typedEqual(
						envelope.interaction,
						interactionProjection(m, r.intent),
					) &&
					typedEqual(
						envelope.controls.recordIds,
						r.result.records.map((x) => x.id),
					) &&
					envelope.controls.continuationAllowed ===
						r.result.scope.continuationAllowed,
				"INTERNAL_ERROR",
			);
			requireDomain(
				bytes(surface).length <= SURFACE_BYTES &&
					bytes({ ...envelope, surface: null }).length <= EVENT_BYTES &&
					bytes(envelope).length <= EVENT_RESPONSE_BYTES,
				"EXECUTION_BUDGET_EXCEEDED",
			);
			session.checkCurrent();
			requireDomain(
				owner === o &&
					owners.get(id ?? "") === o &&
					o.views.get(e.binding.viewId) === view &&
					view.phase === "reserved" &&
					performance.now() < deadline &&
					view.expiresAt > epoch() &&
					o.absolute > epoch(),
				"STATE_CONFLICT",
			);
			view.phase = "ready";
			view.expiresAt = state.expiresAt;
			// Minimal authoritative metadata only. No raw record values, Plan or UI surface retained.
			view.accepted = {
				intent: r.intent,
				presentationId: envelope.presentationId,
				recordIds: controls.recordIds,
				scope: r.result.scope,
				query: r.plan.operations[0].request,
			};
			return json(envelope);
		} catch (e) {
			if (view) {
				view.phase = "failed";
				delete view.accepted;
			}
			return problem(
				performance.now() >= deadline
					? new DomainValidationError("EXECUTION_BUDGET_EXCEEDED")
					: e,
				requestId,
				eventId,
			);
		} finally {
			if (owner && view) {
				owner.busy = false;
				inflight--;
			}
		}
	});
	app.notFound(() => json({ status: 404, title: "Not Found" }, 404));
	return app;
}
