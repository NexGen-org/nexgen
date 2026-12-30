import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import { MessageProcessor, type ProcessableMessage } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { createRoot } from "react-dom/client";
import golden from "../../.contracts/specification/specification/v0.1/integration/fixtures/golden-commerce.json" with {
	type: "json",
};
import { LiteralText } from "../../apps/web-client/src/renderer/literal-text.tsx";

import { safePreviewSurface } from "../../apps/web-client/src/renderer/preview-surface.ts";

const samples = [
	"**bold** [link](https://invalid.example/)",
	"<img src='https://invalid.example/pixel'>",
	"Unicode 日本語 🧪\n改行",
	"",
	"0",
	"false",
];
const processor = new MessageProcessor([basicCatalog]);
async function render() {
	const query = new URLSearchParams(window.location.search);
	if (query.has("live")) {
		const { LiveBrowse } = await import(
			"../../apps/web-client/src/renderer/live-browse.tsx"
		);
		const root = document.getElementById("app");
		if (!root) throw new Error("Missing root");
		createRoot(root).render(<LiveBrowse />);
		return;
	}
	const isBrowse = query.has("browse");
	let previewError = false;
	if (isBrowse) {
		try {
			const response = await fetch("/__local_browse_preview.json", {
				cache: "no-store",
				redirect: "error",
			});
			if (!response.ok) throw new Error("Preview unavailable");
			const text = await response.text();
			if (new TextEncoder().encode(text).length > 4194304)
				throw new Error("Preview too large");
			const value: unknown = JSON.parse(text);
			if (!safePreviewSurface(value)) throw new Error("Invalid preview");
			processor.processMessages([value as ProcessableMessage]);
		} catch {
			previewError = true;
		}
	} else if (query.has("golden")) {
		processor.processMessages([
			golden.expectedResponse.surface as ProcessableMessage,
		]);
	} else
		processor.processMessages([
			{
				version: "1.0",
				createSurface: {
					surfaceId: "literal-probe",
					catalogId: basicCatalog.id,
					components: [
						{
							id: "root",
							component: "Column",
							children: samples.map((_, i) => `text${i}`),
						},
						...samples.map((_, i) => ({
							id: `text${i}`,
							component: "Text",
							text: { "@path": `/slots/s${i}` },
						})),
					],
					dataModel: {
						slots: Object.fromEntries(samples.map((s, i) => [`s${i}`, s])),
					},
				},
			},
		]);
	const root = document.getElementById("app");
	if (!root) throw new Error("Missing probe root");
	createRoot(root).render(
		<MarkdownComponentContext.Provider value={LiteralText}>
			{isBrowse && (
				<p>
					{previewError
						? "ローカル検証スナップショットがありません。確認コマンドを実行してください。"
						: "Local browse — 検証スナップショット（イベント未接続）"}
				</p>
			)}
			{!previewError &&
				Array.from(processor.model.surfacesMap.values()).map((surface) => (
					<A2uiSurface key={surface.id} surface={surface} />
				))}
		</MarkdownComponentContext.Provider>,
	);
}
void render();
