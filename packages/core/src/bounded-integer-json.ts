import { type Node, type ParseError, parseTree } from "jsonc-parser";

export interface JsonBounds {
	bytes: number;
	depth: number;
	nodes: number;
	stringBytes: number;
}
const defaults: JsonBounds = {
	bytes: 262144,
	depth: 16,
	nodes: 20000,
	stringBytes: 8192,
};
const utf8 = new TextEncoder();

/** Normalize a JSON number token only after exact mathematical integer/range checks. */
export function exactSafeInteger(token: string): number {
	const m = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/.exec(
		token,
	);
	if (!m || m[0] !== token) throw new SyntaxError("Invalid number token");
	const fraction = m[3] ?? "";
	let digits = (m[2] + fraction).replace(/^0+/, "");
	if (!digits) return 0;
	const exp = Number(m[4] ?? "0");
	if (!Number.isSafeInteger(exp)) throw new RangeError("Number exponent");
	const shift = exp - fraction.length;
	if (shift < 0) {
		const remove = -shift;
		if (remove >= digits.length || /[1-9]/.test(digits.slice(-remove))) {
			throw new RangeError("Number is not integral");
		}
		digits = digits.slice(0, -remove);
	} else {
		// Never allocate a large exponent's zero padding.
		if (digits.length + shift > 16) throw new RangeError("Unsafe integer");
		digits += "0".repeat(shift);
	}
	if (digits.length > 16) throw new RangeError("Unsafe integer");
	const integer = BigInt(m[1] + digits);
	if (integer > 9007199254740991n || integer < -9007199254740991n)
		throw new RangeError("Unsafe integer");
	return Number(integer);
}

function preflightDepth(text: string, max: number): void {
	let depth = 0;
	let quoted = false;
	let escaped = false;
	for (const ch of text) {
		if (quoted) {
			if (escaped) escaped = false;
			else if (ch === "\\") escaped = true;
			else if (ch === '"') quoted = false;
		} else if (ch === '"') quoted = true;
		else if (ch === "{" || ch === "[") {
			if (++depth > max) throw new RangeError("JSON depth");
		} else if (ch === "}" || ch === "]") depth--;
	}
}

function checkString(value: string, max: number): void {
	// TextDecoder rejects invalid UTF-8 bytes; JSON escapes can still introduce lone surrogates.
	for (const ch of value) {
		const cp = ch.codePointAt(0);
		if (cp !== undefined && cp >= 0xd800 && cp <= 0xdfff)
			throw new SyntaxError("Invalid Unicode");
	}
	if (utf8.encode(value).length > max)
		throw new RangeError("JSON string bytes");
}

/** M1-01 restricted integer-bearing JSON spike, not a general JSON Schema/budget decoder. */
export function parseBoundedIntegerJson(
	bytes: Uint8Array,
	bounds = defaults,
): unknown {
	if (bytes.length > bounds.bytes) throw new RangeError("JSON bytes");
	const text = new TextDecoder("utf-8", {
		fatal: true,
		ignoreBOM: true,
	}).decode(bytes);
	preflightDepth(text, bounds.depth);
	const errors: ParseError[] = [];
	const root = parseTree(text, errors, {
		disallowComments: true,
		allowTrailingComma: false,
		allowEmptyContent: false,
	});
	if (!root || errors.length) throw new SyntaxError("Invalid JSON");
	let count = 0;
	function visit(item: Node, depth: number): unknown {
		if (++count > bounds.nodes || depth > bounds.depth)
			throw new RangeError("JSON bounds");
		switch (item.type) {
			case "number": // Never consume the scanner's JS Number (it may already be rounded).
				return exactSafeInteger(
					text.slice(item.offset, item.offset + item.length),
				);
			case "boolean":
				return item.value;
			case "null":
				return null;
			case "string":
				checkString(item.value, bounds.stringBytes);
				return item.value;
			case "array":
				return (item.children ?? []).map((child) => visit(child, depth + 1));
			case "object": {
				const entries = new Map<string, unknown>();
				for (const entry of item.children ?? []) {
					const key = entry.children?.[0]?.value;
					const child = entry.children?.[1];
					if (typeof key !== "string" || !child)
						throw new SyntaxError("Invalid object");
					checkString(key, bounds.stringBytes);
					if (entries.has(key)) throw new SyntaxError("Duplicate JSON key");
					entries.set(key, visit(child, depth + 1));
				}
				return Object.fromEntries(entries);
			}
			default:
				throw new SyntaxError("Invalid node");
		}
	}
	return visit(root, 1);
}
