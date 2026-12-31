// Trusted client shell for the opt-in Local Event list operations.

import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import { MessageProcessor, type ProcessableMessage } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { Ajv2020 } from "ajv/dist/2020.js";
import { useCallback, useEffect, useRef, useState } from "react";
import event from "../../../../.contracts/specification/specification/v0.1/event/schemas/event.schema.json" with {
	type: "json",
};
import intent from "../../../../.contracts/specification/specification/v0.1/intent/schemas/intent.schema.json" with {
	type: "json",
};
import presentation from "../../../../.contracts/specification/specification/v0.1/presentation/schemas/presentation.schema.json" with {
	type: "json",
};
import resource from "../../../../.contracts/specification/specification/v0.1/resource/schemas/resource.schema.json" with {
	type: "json",
};
import { typedEqual } from "../../../../packages/core/src/browse/default-browse.ts";
import { isList } from "../../../../packages/core/src/browse/selection.ts";
import {
	EVENT_BYTES,
	EVENT_RESPONSE_BYTES,
	isOpaqueId,
	LOCAL_READ_PROFILE,
} from "../../../../packages/core/src/event/profile.ts";
import { LiteralText } from "./literal-text.tsx";
import { safePreviewSurface } from "./preview-surface.ts";
import {
	type Accepted,
	type Action,
	NavigationControls,
	SearchControls,
} from "./search-controls.tsx";

const obj = (v: unknown): v is Record<string, unknown> =>
	typeof v === "object" && v !== null && !Array.isArray(v);
const ajv = new Ajv2020({
	strict: false,
	validateFormats: false,
	ownProperties: true,
});
for (const [kind, schema] of [
	["resource", resource],
	["intent", intent],
	["presentation", presentation],
	["event", event],
] as const)
	ajv.addSchema({ ...schema, $id: `urn:nexgen:${kind}:0.1.0` });
const responseValid = ajv.compile({
	$ref: "urn:nexgen:event:0.1.0#/$defs/response",
});
const problemValid = ajv.compile({
	$ref: "urn:nexgen:event:0.1.0#/$defs/problem",
});
function token() {
	const b = crypto.getRandomValues(new Uint8Array(24));
	return btoa(String.fromCharCode(...b))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/g, "");
}
async function boundedJson(response: Response, max: number) {
	const length = response.headers.get("content-length");
	if (length && Number(length) > max) throw new Error("Invalid response");
	const reader = response.body?.getReader();
	if (!reader) throw new Error("Invalid response");
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > max) throw new Error("Invalid response");
			chunks.push(value);
		}
		const b = new Uint8Array(size);
		let offset = 0;
		for (const c of chunks) {
			b.set(c, offset);
			offset += c.length;
		}
		return JSON.parse(
			new TextDecoder("utf-8", { fatal: true }).decode(b),
		) as unknown;
	} finally {
		void reader.cancel().catch(() => {});
	}
}
function profileMatches(p: unknown) {
	return (
		obj(p) &&
		Object.keys(p).length === Object.keys(LOCAL_READ_PROFILE).length &&
		Object.entries(LOCAL_READ_PROFILE).every(([k, v]) => p[k] === v)
	);
}
const createProcessor = () => new MessageProcessor([basicCatalog]);
export function LiveBrowse() {
	const [processor, setProcessor] = useState<ReturnType<
		typeof createProcessor
	> | null>(null);
	const [accepted, setAccepted] = useState<Accepted | null>(null);
	const [status, setStatus] = useState("一覧の取得を準備中");
	const [busy, setBusy] = useState(false);
	const current = useRef<AbortController | null>(null);
	const request = useCallback(async (action?: Action) => {
		if (current.current) return;
		const controller = new AbortController();
		current.current = controller;
		const signal = controller.signal,
			timer = setTimeout(() => controller.abort(), 15000);
		setProcessor(null);
		setAccepted(null);
		setBusy(true);
		setStatus("一覧を取得中");
		const eventId = token(),
			viewId = token();
		try {
			const bootstrap = await fetch("/v0.1/session", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: "{}",
				cache: "no-store",
				redirect: "error",
				credentials: "same-origin",
				signal,
			});
			if (
				!bootstrap.ok ||
				!bootstrap.headers.get("content-type")?.startsWith("application/json")
			)
				throw new Error("Bootstrap failed");
			const auth = await boundedJson(bootstrap, EVENT_BYTES);
			if (
				!obj(auth) ||
				Object.keys(auth).length !== 1 ||
				!isOpaqueId(auth.csrf)
			)
				throw new Error("Invalid session");
			const payload = {
				specVersion: "0.1.0",
				eventVersion: "0.1.0",
				clientProfile: LOCAL_READ_PROFILE,
				eventId,
				type: action?.type ?? "intent.default",
				binding: action
					? {
							kind: "active",
							stateRef: action.accepted.state.stateRef,
							baseRevision: action.accepted.state.revision,
							presentationId: action.accepted.presentationId,
						}
					: { kind: "start", viewId },
				payload:
					action?.type === "intent.submit"
						? { kind: "structured", proposal: action.proposal }
						: action?.type === "intent.update"
							? action.update
							: action?.type === "resource.navigate"
								? action.navigation
								: { kind: "default", domainId: "shop.example.com" },
			};
			const res = await fetch("/v0.1/events", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-Nexgen-CSRF": auth.csrf,
				},
				body: JSON.stringify(payload),
				cache: "no-store",
				redirect: "error",
				credentials: "same-origin",
				signal,
			});
			const content = res.headers.get("content-type") ?? "";
			if (!res.ok) {
				if (content.startsWith("application/problem+json")) {
					const p = await boundedJson(res, EVENT_BYTES);
					if (
						problemValid(p) &&
						obj(p) &&
						p.status === res.status &&
						(!p.eventId || p.eventId === eventId)
					)
						throw new Error(String(p.code));
				}
				throw new Error("Request failed");
			}
			if (res.status !== 200 || !content.startsWith("application/json"))
				throw new Error("Invalid response");
			const data = await boundedJson(res, EVENT_RESPONSE_BYTES);
			if (
				!responseValid(data) ||
				!obj(data) ||
				data.eventId !== eventId ||
				data.outcome !== "presentation" ||
				!profileMatches(data.clientProfile) ||
				!obj(data.intent) ||
				data.intent.domainId !== "shop.example.com" ||
				!["browse", "search", "detail", "compare"].includes(
					String(data.intent.goal),
				) ||
				(!action && data.intent.goal !== "browse") ||
				!obj(data.state) ||
				!isOpaqueId(data.state.stateRef) ||
				!obj(data.interaction) ||
				data.interaction.domainId !== data.intent.domainId ||
				data.interaction.resourceId !== data.intent.resourceId ||
				!obj(data.controls) ||
				data.controls.continuationAllowed !== false ||
				!safePreviewSurface(data.surface)
			)
				throw new Error("Invalid response");
			const nextAccepted = data as unknown as Accepted;
			const ix = nextAccepted.interaction;
			if (
				!ix.intents.some(
					(i) =>
						i.intentId === nextAccepted.intent.intentId &&
						i.goal === nextAccepted.intent.goal,
				) ||
				new Set(ix.intents.map((i) => i.intentId)).size !== ix.intents.length ||
				ix.intents.some(
					(i) =>
						![...Object.keys(i.filterable), ...i.sortable].every((f) =>
							Object.hasOwn(ix.fields, f),
						),
				) ||
				[
					...nextAccepted.intent.constraints.map((c) => c.field),
					...nextAccepted.intent.preferences.sort.map((s) => s.field),
					...nextAccepted.intent.requirements.sort.map((s) => s.field),
				].some((f) => !Object.hasOwn(ix.fields, f))
			)
				throw new Error("Invalid interaction");
			if (
				action &&
				(nextAccepted.state.stateRef !== action.accepted.state.stateRef ||
					nextAccepted.state.revision === action.accepted.state.revision ||
					nextAccepted.presentationId === action.accepted.presentationId ||
					nextAccepted.intentRevision === action.accepted.intentRevision)
			)
				throw new Error("Invalid state binding");
			if (
				action?.type === "intent.submit" &&
				!typedEqual(nextAccepted.intent, action.proposal)
			)
				throw new Error("Invalid proposal");
			if (
				new Set(nextAccepted.controls.recordIds).size !==
					nextAccepted.controls.recordIds.length ||
				(!isList(nextAccepted.intent) &&
					nextAccepted.controls.navigation.length !== 0) ||
				nextAccepted.controls.navigation.some(
					(n) =>
						!ix.intents.some(
							(i) =>
								i.goal === n.goal &&
								i.intentId === n.intentId &&
								i.label === n.label,
						),
				)
			)
				throw new Error("Invalid controls");
			if (action?.type === "resource.navigate") {
				const n = action.navigation;
				const expected = {
					...action.accepted.intent,
					goal: n.target,
					intentId: n.intentId,
					recordIds: n.recordIds,
				};
				if (
					!typedEqual(expected, nextAccepted.intent) ||
					!typedEqual(
						[...n.recordIds].sort(),
						[...nextAccepted.controls.recordIds].sort(),
					)
				)
					throw new Error("Invalid selection");
			}
			if (action?.type === "intent.update") {
				const expected = structuredClone(action.accepted.intent),
					change = action.update.change;
				switch (change.op) {
					case "add":
						expected.constraints.push(change.after);
						break;
					case "remove":
						expected.constraints = expected.constraints.filter(
							(c) => !typedEqual(c, change.before),
						);
						break;
					case "replace-preferred-sort":
						expected.preferences.sort = change.after;
						break;
					default:
						throw new Error("Unsupported shell operation");
				}
				if (!typedEqual(expected, nextAccepted.intent))
					throw new Error("Invalid update");
			}
			if (current.current !== controller || signal.aborted) return;
			const next = createProcessor();
			next.processMessages([data.surface as ProcessableMessage]);
			if (next.model.surfacesMap.size !== 1) throw new Error("Invalid surface");
			setProcessor(next);
			setAccepted(nextAccepted);
			setStatus(
				isList(nextAccepted.intent)
					? "Engineから取得した一覧"
					: nextAccepted.intent.goal === "detail"
						? "Engineから取得した詳細"
						: "Engineから取得した比較",
			);
		} catch {
			if (current.current === controller) {
				setProcessor(null);
				setAccepted(null);
				setStatus(
					"一覧を取得できませんでした。新しい一覧の取得を明示的に実行してください。",
				);
			}
		} finally {
			clearTimeout(timer);
			if (current.current === controller) {
				current.current = null;
				setBusy(false);
			}
		}
	}, []);
	useEffect(() => {
		void request();
		return () => {
			current.current?.abort();
			current.current = null;
		};
	}, [request]);
	return (
		<MarkdownComponentContext.Provider value={LiteralText}>
			<p role="status">{status}</p>
			<button type="button" disabled={busy} onClick={() => void request()}>
				新しい一覧を取得
			</button>
			{accepted && isList(accepted.intent) && (
				<>
					{" "}
					<SearchControls
						key={accepted.presentationId}
						accepted={accepted}
						send={(a) => void request(a)}
					/>
					<NavigationControls
						key={accepted.presentationId}
						accepted={accepted}
						send={(a) => void request(a)}
					/>
				</>
			)}
			{processor &&
				Array.from(processor.model.surfacesMap.values()).map((surface) => (
					<A2uiSurface key={surface.id} surface={surface} />
				))}
		</MarkdownComponentContext.Provider>
	);
}
