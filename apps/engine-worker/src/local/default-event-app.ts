// Local loopback-only, opt-in same-origin default-browse Event boundary.
// No production auth, mutation, AI, continuation or automatic replay.

import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { parseBoundedIntegerJson } from "../../../../packages/core/src/bounded-integer-json.ts";
import {
	applyIntentUpdate,
	type BrowseValidators,
	bytes,
	type DefaultIntent,
	type IntentUpdate,
	type Proposal,
	proposalOf,
	typedEqual,
} from "../../../../packages/core/src/browse/default-browse.ts";
import {
	isListIntent,
	type Navigation,
	navigationProposal,
	type ReadIntent,
	type ReadProposal,
	type SelectionScope,
} from "../../../../packages/core/src/browse/selection.ts";
import type {
	DataSchema,
	IntentDefinition,
	Semantics,
	ValidatedManifest,
} from "../../../../packages/core/src/domain/manifest.ts";
import {
	DomainValidationError,
	requireDomain,
} from "../../../../packages/core/src/domain/registry.ts";
import {
	EVENT_BYTES,
	EVENT_RESPONSE_BYTES,
	isOpaqueId,
	LOCAL_READ_PROFILE,
	SURFACE_BYTES,
} from "../../../../packages/core/src/event/profile.ts";
import type { SurfaceChecks } from "./browse-contracts.ts";
import { runDefaultBrowse } from "./default-browse-session.ts";
import type { ErrorMapping, EventChecks } from "./event-contracts.ts";
import { localReadDeclarations } from "./list-policy.ts";
import type { LocalMockReadSession } from "./mock-read-session.ts";
import { runSelection } from "./selection-session.ts";

const cookieName = "nexgen_local_owner";
// Conservative process-wide caps, in addition to the per-owner/per-view contract limits.
// 64 * 48 KiB accepted metadata + 4096 * <=128-byte IDs + bounded owner/view overhead.
const MAX_LOCAL_VIEWS = 64,
	MAX_LOCAL_EVENT_IDS = 4096,
	MAX_ACCEPTED_BYTES = 49152;
const token = () => randomBytes(24).toString("base64url");
const epoch = () => Math.floor(Date.now() / 1000);
const fail = (code: string): never => {
	throw new DomainValidationError(code);
};
const obj = (v: unknown): v is Record<string, unknown> =>
	typeof v === "object" && v !== null && !Array.isArray(v);
type View = {
	eventIds: Set<string>;
	stateRef: string;
	revision: string;
	phase: "reserved" | "ready" | "failed";
	deadline: number;
	expiresAt: number;
	absolute: number;
	accepted?: {
		intent: ReadIntent;
		presentationId: string;
		recordIds: string[];
		scope:
			| SelectionScope
			| {
					collectionRevision: string;
					offset: number;
					limit: number;
					hasMore: boolean;
					continuationAllowed: boolean;
			  };
		query?: {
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
type Start = { kind: "start"; viewId: string };
type Active = {
	kind: "active";
	stateRef: string;
	baseRevision: string;
	presentationId: string;
};
type ListEvent =
	| {
			eventId: string;
			type: "intent.default";
			binding: Start;
			payload: { kind: "default"; domainId: string };
	  }
	| {
			eventId: string;
			type: "intent.submit";
			binding: Start | Active;
			payload: { kind: "structured"; proposal: Proposal };
	  }
	| {
			eventId: string;
			type: "intent.update";
			binding: Active;
			payload: IntentUpdate;
	  }
	| {
			eventId: string;
			type: "resource.navigate";
			binding: Active;
			payload: Navigation;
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
function intentProjection(i: ReadIntent): ReadProposal {
	return isListIntent(i) ? proposalOf(i) : proposalOf(i);
}
// Only implemented, permitted same-resource read declarations; labels are plain data.
function interactionProjection(m: ValidatedManifest, i: ReadIntent) {
	const r = m.manifest.resources.find((x) => x.id === i.resourceId);
	requireDomain(r, "OPERATION_NOT_ALLOWED");
	const schema = m.manifest.schemas[r.schemaId].definition as DataSchema;
	const sem = m.manifest.semantics[r.semanticsId].definition as Semantics;
	const fields = Object.fromEntries(
		Object.entries(schema.properties).map(([id, dataSchema]) => [
			id,
			{ dataSchema, semantic: sem.fields[id] },
		]),
	);
	const intents = localReadDeclarations(m, r.id).map((d) => {
		const def = d.definition as IntentDefinition;
		return {
			intentId: d.id,
			goal: def.goal,
			label: def.label,
			filterable: def.allowedFilters,
			sortable: def.allowedSort,
		};
	});
	requireDomain(
		intents.some((d) => d.intentId === i.intentId),
		"OPERATION_NOT_ALLOWED",
	);
	return { domainId: i.domainId, resourceId: i.resourceId, fields, intents };
}
function navigationControls(
	m: ValidatedManifest,
	i: ReadIntent,
	visible: readonly string[],
) {
	if (!isListIntent(i)) return [];
	const choices = localReadDeclarations(m, i.resourceId).flatMap((d) => {
		const def = d.definition as IntentDefinition;
		const goal = def.goal;
		if (goal !== "detail" && goal !== "compare") return [];
		const count = goal === "detail" ? 1 : 2;
		if (
			visible.length < count ||
			(i.requirements.maxItems ?? 50) < count ||
			!i.constraints.every(
				(c) =>
					Object.hasOwn(def.allowedFilters, c.field) &&
					def.allowedFilters[c.field].includes(c.operator),
			) ||
			!i.requirements.sort.every((s) => def.allowedSort.includes(s.field))
		)
			return [];
		return [{ goal, intentId: d.id, label: def.label }];
	});
	requireDomain(choices.length <= 32, "EXECUTION_BUDGET_EXCEEDED");
	return choices;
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
					if (v.expiresAt <= now) delete v.accepted;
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
		json({
			status: "ok",
			environment: "local",
			phase: "M1-04-selection-events",
		}),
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
			// Strict schema above; only implemented paths may reserve work.
			const e = raw as ListEvent;
			if (
				![
					"intent.default",
					"intent.submit",
					"intent.update",
					"resource.navigate",
				].includes(e.type) ||
				!["start", "active"].includes(e.binding.kind)
			)
				fail("OPERATION_NOT_ALLOWED");
			const binding = e.binding;
			let key: string,
				prior: ReadIntent | undefined,
				proposal: Proposal | undefined,
				existing: View | undefined;
			if (binding.kind === "start") {
				key = binding.viewId;
				if (o.views.has(key)) fail("STATE_CONFLICT");
				if (o.views.size >= 32) fail("RESTART_REQUIRED");
			} else {
				const found = [...o.views].find(
					([, v]) => v.stateRef === binding.stateRef,
				);
				if (!found || found[1].expiresAt <= epoch())
					return fail("STATE_EXPIRED");
				[key, existing] = found;
				if (
					existing.phase !== "ready" ||
					!existing.accepted ||
					existing.revision !== binding.baseRevision ||
					existing.accepted.presentationId !== binding.presentationId
				)
					return fail("STATE_CONFLICT");
				if (existing.eventIds.size >= 512) fail("RESTART_REQUIRED");
				prior = existing.accepted.intent;
			}
			let totalViews = 0,
				totalIds = 0;
			for (const scope of owners.values()) {
				totalViews += scope.views.size;
				for (const v of scope.views.values()) totalIds += v.eventIds.size;
			}
			if (
				(!existing && totalViews >= MAX_LOCAL_VIEWS) ||
				totalIds >= MAX_LOCAL_EVENT_IDS
			)
				fail("RESTART_REQUIRED");
			if ([...o.views.values()].some((v) => v.eventIds.has(e.eventId)))
				fail("STATE_CONFLICT");
			if (e.type === "intent.submit") {
				proposal = e.payload.proposal;
				if (!["browse", "search"].includes(proposal.goal))
					fail("OPERATION_NOT_ALLOWED");
			}
			if (e.type === "intent.update") {
				if (!prior || !isListIntent(prior))
					return fail("OPERATION_NOT_ALLOWED");
				proposal = applyIntentUpdate(prior, e.payload);
			}
			if (e.type === "resource.navigate") {
				if (!prior || !isListIntent(prior) || !existing?.accepted)
					return fail("OPERATION_NOT_ALLOWED");
				// Pre-I/O authorization: only current visible IDs, never a historical selection.
				navigationProposal(prior, existing.accepted.recordIds, e.payload);
			}
			const domain =
				e.type === "intent.default"
					? e.payload.domainId
					: e.type === "resource.navigate"
						? prior?.domainId
						: proposal?.domainId;
			if (domain !== "shop.example.com") return fail("OPERATION_NOT_ALLOWED");
			if (o.window + 60 <= epoch()) {
				o.window = epoch();
				o.attempts = 0;
			}
			if (++o.attempts > 16 || inflight >= 4) fail("RATE_LIMIT_EXCEEDED");
			if (o.busy) fail("STATE_CONFLICT");
			if (performance.now() >= deadline) fail("EXECUTION_BUDGET_EXCEEDED");
			// Synchronous CAS consumes event and invalidates old presentation before first await.
			owner = o;
			const absolute =
				existing?.absolute ?? Math.min(epoch() + 3600, o.absolute);
			view = existing ?? {
				eventIds: new Set<string>(),
				stateRef: token(),
				revision: "",
				phase: "reserved",
				deadline,
				absolute,
				expiresAt: Math.min(epoch() + 900, absolute),
			};
			view.eventIds.add(e.eventId);
			view.revision = randomUUID();
			view.phase = "reserved";
			view.deadline = deadline;
			o.views.set(key, view);
			o.busy = true;
			inflight++;
			const session = await opts.open(domain, deadline);
			const r =
				e.type === "resource.navigate"
					? await runSelection(
							session,
							opts.browse,
							opts.surface,
							prior as DefaultIntent,
							existing?.accepted?.recordIds ?? [],
							e.payload,
						)
					: await runDefaultBrowse(
							session,
							opts.browse,
							opts.surface,
							() => randomUUID(),
							proposal,
							e.type === "intent.update" ? (prior as DefaultIntent) : undefined,
						);
			const m = session.context,
				intent = intentProjection(r.intent),
				interaction = interactionProjection(m, r.intent);
			const controls = {
				recordIds: r.result.records.map((x) => x.id),
				navigation: navigationControls(
					m,
					r.intent,
					r.result.records.map((x) => x.id),
				),
				continuationAllowed:
					r.result.scope.kind === "page" && r.result.scope.continuationAllowed,
			};
			const state = {
				stateRef: view.stateRef,
				revision: view.revision,
				expiresAt: Math.min(epoch() + 900, view.absolute),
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
					typedEqual(
						envelope.controls.navigation,
						navigationControls(
							m,
							r.intent,
							r.result.records.map((x) => x.id),
						),
					) &&
					envelope.controls.continuationAllowed ===
						(r.result.scope.kind === "page" &&
							r.result.scope.continuationAllowed),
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
					o.views.get(key) === view &&
					view.phase === "reserved" &&
					performance.now() < deadline &&
					view.expiresAt > epoch() &&
					o.absolute > epoch(),
				"STATE_CONFLICT",
			);
			// Minimal authoritative metadata only. No raw record values, Plan or UI surface retained.
			const accepted = {
				intent: r.intent,
				presentationId: envelope.presentationId,
				recordIds: controls.recordIds,
				scope: r.result.scope,
				...(r.plan.operations[0].type === "resource.query"
					? { query: r.plan.operations[0].request }
					: {}),
			};
			requireDomain(
				bytes(accepted).length <= MAX_ACCEPTED_BYTES,
				"EXECUTION_BUDGET_EXCEEDED",
			);
			view.accepted = accepted;
			view.phase = "ready";
			view.expiresAt = state.expiresAt;
			return json(envelope);
		} catch (e) {
			if (view) {
				view.phase = "failed";
				// Keep last accepted normalized intent metadata only; presentation is no longer eligible.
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
