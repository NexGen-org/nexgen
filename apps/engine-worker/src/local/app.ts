import { Hono } from "hono";

/** Local readiness only. No event, remote fetch, LLM, or business write path exists yet. */
export const app = new Hono();
app.get("/healthz", (c) => {
	c.header("Cache-Control", "no-store");
	return c.json({ status: "ok", environment: "local", phase: "M1-01" });
});
app.notFound((c) => {
	c.header("Cache-Control", "no-store");
	return c.json({ status: 404, title: "Not Found" }, 404);
});
