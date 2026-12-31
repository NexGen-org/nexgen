// Trusted shell, not remotely generated controls. Capabilities come from the validated interaction projection.
import { useState } from "react";
import type {
	IntentUpdate,
	Predicate,
	Proposal,
	Sort,
} from "../../../../packages/core/src/browse/default-browse.ts";
import type {
	Navigation,
	ReadProposal,
} from "../../../../packages/core/src/browse/selection.ts";
import type {
	FieldSchema,
	Semantics,
} from "../../../../packages/core/src/domain/manifest.ts";
export type Interaction = {
	domainId: string;
	resourceId: string;
	fields: Record<
		string,
		{
			dataSchema: FieldSchema;
			semantic: Semantics["fields"][string] & Predicate["semantic"];
		}
	>;
	intents: {
		intentId: string;
		goal: ReadProposal["goal"];
		label: string;
		filterable: Record<string, string[]>;
		sortable: string[];
	}[];
};
export type Accepted = {
	intent: ReadProposal;
	controls: {
		recordIds: string[];
		navigation: {
			goal: "detail" | "compare";
			intentId: string;
			label: string;
		}[];
		continuationAllowed: boolean;
	};
	intentRevision: string;
	presentationId: string;
	state: { stateRef: string; revision: string; expiresAt: number };
	interaction: Interaction;
};
export type Action =
	| { type: "intent.submit"; proposal: Proposal; accepted: Accepted }
	| { type: "intent.update"; update: IntentUpdate; accepted: Accepted }
	| { type: "resource.navigate"; navigation: Navigation; accepted: Accepted };
const operatorLabels: Record<string, string> = {
	eq: "等しい",
	contains: "含む",
	lte: "以下",
	gte: "以上",
	lt: "未満",
	gt: "超える",
};
function fieldLabel(f: Interaction["fields"][string]) {
	const s = f.semantic;
	return s.kind === "money"
		? `${s.label} (${s.currency}, ${s.basis === "one-time" ? "一括" : "月額"})`
		: s.kind === "quantity"
			? `${s.label} (${s.unit}, scale ${s.scale})`
			: s.label;
}
function makePredicate(
	interaction: Interaction,
	field: string,
	operator: string,
	raw: string,
): Predicate | undefined {
	const f = interaction.fields[field];
	if (!f || !operator || raw === "") return;
	const type = f.dataSchema.type;
	// Exact integer syntax, no conversion/rounding from floats; displayed unit is storage unit.
	const value =
		type === "integer"
			? Number(raw)
			: type === "boolean"
				? raw === "true"
				: raw;
	if (
		type === "integer" &&
		(!/^-?\d+$/.test(raw) ||
			!Number.isSafeInteger(value) ||
			Number(value) < (f.dataSchema.minimum ?? Number.MIN_SAFE_INTEGER) ||
			Number(value) > (f.dataSchema.maximum ?? Number.MAX_SAFE_INTEGER))
	)
		return;
	if (type === "string" && [...raw].length > (f.dataSchema.maxLength ?? 0))
		return;
	if (type === "boolean" && !["true", "false"].includes(raw)) return;
	if (f.dataSchema.enum && !f.dataSchema.enum.includes(value)) return;
	const { label: _label, role: _role, ...semantic } = f.semantic;
	return { field, operator, value, semantic };
}
export function SearchControls({
	accepted,
	send,
}: {
	accepted: Accepted;
	send: (a: Action) => void;
}) {
	const { interaction, intent } = accepted;
	const active = interaction.intents.find(
		(i) => i.intentId === intent.intentId,
	);
	const searches = interaction.intents.filter((i) => i.goal === "search");
	const [searchId, setSearchId] = useState(searches[0]?.intentId ?? "");
	const selected = searches.find((i) => i.intentId === searchId);
	const [field, setField] = useState(
		Object.keys(selected?.filterable ?? {})[0] ?? "",
	);
	const [operator, setOperator] = useState(
		selected?.filterable[field]?.[0] ?? "",
	);
	const [value, setValue] = useState("");
	const [sortField, setSortField] = useState(
		intent.preferences.sort[0]?.field ?? "",
	);
	const [direction, setDirection] = useState<"asc" | "desc">(
		intent.preferences.sort[0]?.direction ?? "asc",
	);
	const [error, setError] = useState("");
	const choice = selected?.filterable[field]?.includes(operator)
		? makePredicate(interaction, field, operator, value)
		: undefined;
	const sort: Sort = sortField ? [{ field: sortField, direction }] : [];
	const update = (change: IntentUpdate["change"]) =>
		send({
			type: "intent.update",
			accepted,
			update: { baseRevision: accepted.intentRevision, change },
		});
	return (
		<section aria-label="検索と並び替え">
			<h2>検索・絞り込み</h2>
			{selected && (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						if (value !== "" && !choice) {
							setError("条件の入力値を確認してください");
							return;
						}
						if (sortField && !selected.sortable.includes(sortField)) {
							setError("検索の並び順を確認してください");
							return;
						}
						send({
							type: "intent.submit",
							accepted,
							proposal: {
								domainId: interaction.domainId,
								resourceId: interaction.resourceId,
								intentId: selected.intentId,
								goal: "search",
								recordIds: [],
								constraints: choice ? [choice] : [],
								requirements: { sort: [] },
								preferences: { sort },
							},
						});
					}}
				>
					<label>
						検索種別{" "}
						<select
							value={searchId}
							onChange={(e) => {
								const id = e.target.value;
								setSearchId(id);
								const d = searches.find((i) => i.intentId === id);
								const f = Object.keys(d?.filterable ?? {})[0] ?? "";
								setField(f);
								setOperator(d?.filterable[f]?.[0] ?? "");
								setValue("");
								setSortField("");
							}}
						>
							{searches.map((d) => (
								<option key={d.intentId} value={d.intentId}>
									{d.label}
								</option>
							))}
						</select>
					</label>
					<label>
						条件項目{" "}
						<select
							value={field}
							onChange={(e) => {
								const f = e.target.value;
								setField(f);
								setOperator(selected.filterable[f]?.[0] ?? "");
								setValue("");
							}}
						>
							{Object.keys(selected.filterable)
								.filter((f) => Object.hasOwn(interaction.fields, f))
								.map((f) => (
									<option key={f} value={f}>
										{fieldLabel(interaction.fields[f])}
									</option>
								))}
						</select>
					</label>
					<label>
						比較条件{" "}
						<select
							value={operator}
							onChange={(e) => setOperator(e.target.value)}
						>
							{(selected.filterable[field] ?? [])
								.filter((o) => Object.hasOwn(operatorLabels, o))
								.map((o) => (
									<option key={o} value={o}>
										{operatorLabels[o]}
									</option>
								))}
						</select>
					</label>
					<label>
						条件値{" "}
						<input value={value} onChange={(e) => setValue(e.target.value)} />
					</label>
					<button type="submit">新しい検索（条件を置き換える）</button>
					{active?.goal === "search" &&
						active.intentId === selected.intentId && (
							<button
								type="button"
								disabled={!choice}
								onClick={() => {
									if (choice) update({ op: "add", after: choice });
								}}
							>
								条件を追加
							</button>
						)}
				</form>
			)}
			{intent.constraints.map((c, i) => (
				<p key={JSON.stringify(c)}>
					{fieldLabel(interaction.fields[c.field])}{" "}
					{operatorLabels[c.operator] ?? c.operator} {String(c.value)}{" "}
					<button
						type="button"
						aria-label={`条件 ${i + 1} を削除`}
						onClick={() => update({ op: "remove", before: c })}
					>
						削除
					</button>
				</p>
			))}
			<label>
				優先並び順{" "}
				<select
					value={sortField}
					onChange={(e) => setSortField(e.target.value)}
				>
					<option value="">指定なし</option>
					{[
						...new Set([
							...(active?.sortable ?? []),
							...(selected?.sortable ?? []),
						]),
					].map((f) => (
						<option key={f} value={f}>
							{fieldLabel(interaction.fields[f])}
						</option>
					))}
				</select>
			</label>
			<label>
				方向{" "}
				<select
					value={direction}
					onChange={(e) =>
						setDirection(e.target.value === "desc" ? "desc" : "asc")
					}
				>
					<option value="asc">昇順</option>
					<option value="desc">降順</option>
				</select>
			</label>
			<button
				type="button"
				disabled={!!sortField && !active?.sortable.includes(sortField)}
				onClick={() => {
					if (
						JSON.stringify(sort) === JSON.stringify(intent.preferences.sort)
					) {
						setError("並び順に変更がありません");
						return;
					}
					update({
						op: "replace-preferred-sort",
						before: intent.preferences.sort,
						after: sort,
					});
				}}
			>
				並び順を変更（条件を維持）
			</button>
			{error && <p role="alert">{error}</p>}
		</section>
	);
}

export function NavigationControls({
	accepted,
	send,
}: {
	accepted: Accepted;
	send: (a: Action) => void;
}) {
	const [ids, setIds] = useState<string[]>([]);
	const limit = Math.min(5, accepted.intent.requirements.maxItems ?? 5);
	if (!accepted.controls.navigation.length) return null;
	return (
		<section aria-label="詳細・比較">
			<h2>詳細・比較</h2>
			<p>詳細は1件、比較は2〜{limit}件を選択してください。</p>
			{accepted.controls.recordIds.map((id) => (
				<label key={id}>
					<input
						type="checkbox"
						checked={ids.includes(id)}
						disabled={!ids.includes(id) && ids.length >= limit}
						onChange={(e) =>
							setIds((old) =>
								e.target.checked ? [...old, id] : old.filter((x) => x !== id),
							)
						}
					/>
					{id}{" "}
				</label>
			))}
			{accepted.controls.navigation.map((n) => (
				<button
					type="button"
					key={n.intentId}
					disabled={
						n.goal === "detail"
							? ids.length !== 1
							: ids.length < 2 || ids.length > limit
					}
					onClick={() =>
						send({
							type: "resource.navigate",
							accepted,
							navigation: {
								target: n.goal,
								intentId: n.intentId,
								recordIds: ids.slice(),
							},
						})
					}
				>
					{n.label}を表示
				</button>
			))}
		</section>
	);
}
