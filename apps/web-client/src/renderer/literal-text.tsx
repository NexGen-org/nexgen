/** Fixed read profile: React escapes content; preserve line breaks, never invoke Markdown. */
export function LiteralText({ markdown }: { markdown: string }) {
	return (
		<span
			style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
			data-testid="literal-text"
		>
			{markdown}
		</span>
	);
}
