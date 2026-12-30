import { A2uiSurface, MarkdownComponentContext } from "@a2ui/react";
import { MessageProcessor, type ProcessableMessage } from "@a2ui/web_core";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import { createRoot } from "react-dom/client";
import golden from "../../.contracts/specification/specification/v0.1/integration/fixtures/golden-commerce.json" with {
	type: "json",
};
import { LiteralText } from "../../apps/web-client/src/renderer/literal-text.tsx";

const samples = [
	"**bold** [link](https://invalid.example/)",
	"<img src='https://invalid.example/pixel'>",
	"Unicode 日本語 🧪\n改行",
	"",
	"0",
	"false",
];
const processor = new MessageProcessor([basicCatalog]);
if (new URLSearchParams(window.location.search).has("golden")) {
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
		{Array.from(processor.model.surfacesMap.values()).map((surface) => (
			<A2uiSurface key={surface.id} surface={surface} />
		))}
	</MarkdownComponentContext.Provider>,
);
