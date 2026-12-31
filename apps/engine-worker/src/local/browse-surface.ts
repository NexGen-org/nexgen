import {
	bytes,
	typedEqual,
} from "../../../../packages/core/src/browse/default-browse.ts";
import type { ReadPresentation as BrowsePresentation } from "../../../../packages/core/src/browse/selection.ts";
import {
	deepFreeze,
	requireDomain,
} from "../../../../packages/core/src/domain/registry.ts";
import type { Scalar } from "../../../../packages/core/src/domain/resource.ts";
import type { SurfaceChecks } from "./browse-contracts.ts";

const catalogId =
	"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
type Field = BrowsePresentation["dataModel"]["fields"][string] & {
	scale?: number;
	currency?: string;
	basis?: string;
	unit?: string;
};
type Column = { id: string; component: "Column"; children: string[] };
type Text = { id: string; component: "Text"; text: { "@path": string } };
export type BrowseSurface = {
	version: "1.0";
	createSurface: {
		surfaceId: string;
		catalogId: string;
		components: (Column | Text)[];
		dataModel: { slots: Record<string, string> };
	};
};
// Preserve newline and literal markup; visibly escape dangerous controls/bidi formatting.
function display(s: string) {
	return s.replace(
		// biome-ignore lint/suspicious/noControlCharactersInRegex: explicitly make control characters visible
		/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
		(c) => `\\u{${c.codePointAt(0)?.toString(16)}}`,
	);
}
function format(field: Field, value: Scalar | undefined) {
	if (value === undefined) return "未提供";
	if (field.kind === "text" || field.kind === "category")
		return value === "" ? "（空文字）" : display(String(value));
	if (field.kind === "boolean") return value === true ? "true" : "false";
	requireDomain(
		typeof value === "number" && Number.isSafeInteger(value),
		"PRESENTATION_INVALID",
	);
	if (field.kind === "money")
		return `${value} JPY (${field.basis === "per-month" ? "月額" : "一括"})`;
	const scale = field.scale ?? 0,
		n = BigInt(value),
		neg = n < 0n,
		digits = (neg ? -n : n).toString().padStart(scale + 1, "0");
	return `${neg ? "-" : ""}${scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits} ${field.unit}`;
}
function headings(p: BrowsePresentation) {
	const d = p.dataModel;
	const sortText = (sort: typeof d.effectiveSort) =>
		sort.length
			? sort
					.map(
						(s) =>
							`${display(d.fields[s.field].label)} ${s.direction === "asc" ? "昇順" : "降順"}`,
					)
					.join(" / ")
			: "なし";
	const conditions = d.constraints.map(
		(c) =>
			`${display(d.fields[c.field].label)} ${c.operator} ${(Array.isArray(c.value) ? c.value : [c.value]).map((v) => format(d.fields[c.field], v)).join(", ")}`,
	);
	if (d.requirements.maxItems !== undefined)
		conditions.push(`最大 ${d.requirements.maxItems} 件`);
	return [
		p.ir.purpose === "detail"
			? "詳細"
			: p.ir.purpose === "compare"
				? "比較"
				: "一覧",
		`Domain: ${d.domainId}`,
		`Resource: ${d.resourceId}`,
		`条件: ${conditions.join(" / ") || "なし"}`,
		`必須並び順: ${sortText(d.requirements.sort)}`,
		`優先並び順: ${sortText(d.preferences.sort)}`,
		`未適用の優先条件: ${d.unappliedPreferences.map((s) => `${display(d.fields[s.field].label)} ${s.direction} (${s.reason})`).join(" / ") || "なし"}`,
		`実効並び順: ${[...d.effectiveSort.map((s) => `${display(d.fields[s.field].label)} ${s.direction === "asc" ? "昇順" : "降順"}`), "ID 昇順（同値時）"].join(" / ")}`,
	];
}
function scope(p: BrowsePresentation) {
	const d = p.dataModel;
	if (d.scope.kind === "selection")
		return [
			`選択範囲: ${d.scope.recordIds.join(" / ")} / 件数 ${d.records.length}`,
			...d.records.map((r) => `取得Revision: ${r.id} / ${display(r.revision)}`),
			"選択した商品の個別GET結果（同一時点の一括取得ではありません）",
		];
	return [
		`取得範囲: offset ${d.scope.offset} / 件数 ${d.records.length} / limit ${d.scope.limit}`,
		`collectionRevision: ${display(d.scope.collectionRevision)}`,
		`続き: ${d.scope.hasMore ? "あり" : "なし"}（Domain応答） / 次ページ: 不可 / ${d.scope.stopReason}`,
	];
}
/** Fixed Column/Text projection with complete field order and no external data or actions. */
export function buildBrowseSurface(
	p: BrowsePresentation,
	surfaceId: string,
): BrowseSurface {
	const d = p.dataModel,
		components: (Column | Text)[] = [],
		root: Column = { id: "root", component: "Column", children: [] },
		slots: Record<string, string> = {};
	components.push(root);
	let i = 0;
	const append = (value: string, parent: Column) => {
		const n = String(++i).padStart(3, "0"),
			id = `text_${n}`,
			slot = `s${n}`;
		slots[slot] = value;
		parent.children.push(id);
		components.push({
			id,
			component: "Text",
			text: { "@path": `/slots/${slot}` },
		});
	};
	for (const s of headings(p)) append(s, root);
	if (!d.records.length) append("該当なし", root);
	for (const [index, record] of d.records.entries()) {
		const block: Column = {
			id: `record_${index + 1}`,
			component: "Column",
			children: [],
		};
		root.children.push(block.id);
		components.push(block);
		append(record.id, block);
		for (const id of p.ir.fields)
			append(
				`${display(d.fields[id].label)}: ${format(d.fields[id], Object.hasOwn(record.data, id) ? record.data[id] : undefined)}`,
				block,
			);
	}
	for (const s of scope(p)) append(s, root);
	return {
		version: "1.0",
		createSurface: { surfaceId, catalogId, components, dataModel: { slots } },
	};
}
/** Independent graph and semantic coverage validation: derive expected sequence and grouping from accepted IR. */
export function validateBrowseSurface(
	raw: unknown,
	p: BrowsePresentation,
	surfaceId: string,
	v: SurfaceChecks,
): BrowseSurface {
	requireDomain(v.narrow(raw) && v.wire(raw), "PRESENTATION_INCOMPATIBLE");
	const s = raw as BrowseSurface,
		c = s.createSurface;
	requireDomain(
		c.surfaceId === surfaceId &&
			surfaceId !== p.ir.id &&
			surfaceId !== p.dataModel.id &&
			c.catalogId === catalogId &&
			bytes(s).length <= 4194304,
		"PRESENTATION_INVALID",
	);
	const byId = new Map(c.components.map((x) => [x.id, x])),
		used = new Set<string>(),
		slots = new Set<string>();
	requireDomain(
		byId.size === c.components.length && c.components.every(v.component),
		"PRESENTATION_INVALID",
	);
	function visit(id: string, depth: number): string | string[] {
		requireDomain(depth <= 16 && !used.has(id), "PRESENTATION_INVALID");
		const node = byId.get(id);
		requireDomain(node, "PRESENTATION_INVALID");
		used.add(id);
		if (node.component === "Column")
			return node.children.map((child) => {
				const x = visit(child, depth + 1);
				requireDomain(typeof x === "string", "PRESENTATION_INVALID");
				return x;
			});
		const key = /^\/slots\/(s[0-9]{1,6})(?![\s\S])/.exec(
			node.text["@path"],
		)?.[1];
		requireDomain(
			key && Object.hasOwn(c.dataModel.slots, key) && !slots.has(key),
			"PRESENTATION_INVALID",
		);
		slots.add(key);
		const value = c.dataModel.slots[key];
		requireDomain(bytes(value).length <= 16384, "PRESENTATION_LIMIT_EXCEEDED");
		return value;
	}
	const root = byId.get("root");
	requireDomain(root?.component === "Column", "PRESENTATION_INVALID");
	used.add("root");
	const actual = root.children.map((id) => visit(id, 1));
	const expected: (string | string[])[] = [...headings(p)];
	if (!p.dataModel.records.length) expected.push("該当なし");
	for (const row of p.dataModel.records) {
		expected.push([
			row.id,
			...p.ir.fields.map(
				(k) =>
					`${display(p.dataModel.fields[k].label)}: ${format(p.dataModel.fields[k], Object.hasOwn(row.data, k) ? row.data[k] : undefined)}`,
			),
		]);
	}
	expected.push(...scope(p));
	requireDomain(
		used.size === byId.size &&
			slots.size === Object.keys(c.dataModel.slots).length &&
			typedEqual(actual, expected),
		"PRESENTATION_SEMANTIC_MISMATCH",
	);
	return deepFreeze(s);
}
