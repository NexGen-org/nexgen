import { mkdirSync, rmSync, writeFileSync, renameSync } from "node:fs";
// Explicit test harness: one fresh default read, output only validated A2UI surface.
import { loadLocalReadContracts } from "../../apps/engine-worker/src/local/local-contracts.ts";
import { loadBrowseContracts } from "../../apps/engine-worker/src/local/browse-contracts.ts";
import { LocalMockReadSession } from "../../apps/engine-worker/src/local/mock-read-session.ts";
import { runDefaultBrowse } from "../../apps/engine-worker/src/local/default-browse-session.ts";
const preview =
	process.argv.slice(2).length === 1 && process.argv[2] === "--preview";
if (process.argv.length > 2 && !preview) throw new Error("Unknown option");
const target = "dist/local-browse-preview.json";
if (preview) {
	mkdirSync("dist", { recursive: true });
	rmSync(target, { force: true });
}
const { registry, validators } = loadLocalReadContracts();
const { browse, surface } = loadBrowseContracts(validators);
const session = await LocalMockReadSession.open(
	() => registry,
	"shop.example.com",
	8788,
	validators,
);
const output = await runDefaultBrowse(session, browse, surface);
if (preview) {
	const temp = `${target}.tmp`;
	writeFileSync(temp, JSON.stringify(output.surface), { mode: 0o600 });
	renameSync(temp, target);
	console.log(`Validated Local browse snapshot created: ${target}`);
} else console.log(JSON.stringify(output.surface, null, 2));
