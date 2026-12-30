// Opt-in Local-only event Engine; separate from the existing readiness-only runtime.
import { serve } from "@hono/node-server";
import { loadBrowseContracts } from "./browse-contracts.ts";
import { createDefaultEventApp } from "./default-event-app.ts";
import { compileEventChecks, type ErrorMapping } from "./event-contracts.ts";
import {
	loadLocalReadContracts,
	openPinnedSpecification,
} from "./local-contracts.ts";
import { LocalMockReadSession } from "./mock-read-session.ts";
if (process.env.NEXGEN_ENV !== "local") throw new Error("Local only");
const origin = process.env.NEXGEN_ORIGIN ?? "http://localhost:4173";
const { registry, validators } = loadLocalReadContracts();
const { browse, surface } = loadBrowseContracts(validators);
const schema = openPinnedSpecification();
const checks = compileEventChecks(schema);
const mapping = schema("event/error-mapping.json") as ErrorMapping;
const app = createDefaultEventApp({
	origin,
	checks,
	mapping,
	browse,
	surface,
	open: (domain, deadline) =>
		LocalMockReadSession.open(
			() => registry,
			domain,
			8788,
			validators,
			deadline,
		),
});
const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 8789 });
for (const signal of ["SIGINT", "SIGTERM"] as const)
	process.once(signal, () => server.close());
