import { serve } from "@hono/node-server";
import { app } from "./app.ts";

if (process.env.NEXGEN_ENV && process.env.NEXGEN_ENV !== "local") {
	throw new Error("M1-01 entry point is Local only");
}
const hostname = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535)
	throw new Error("Invalid PORT");
const server = serve({ fetch: app.fetch, hostname, port });
for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.once(signal, () => server.close());
}
