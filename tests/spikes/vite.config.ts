import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	plugins: [
		{
			name: "local-browse-snapshot",
			configureServer(server) {
				server.middlewares.use((req, res, next) => {
					if (req.url !== "/__local_browse_preview.json") return next();
					res.setHeader("Cache-Control", "no-store");
					if (req.method !== "GET") {
						res.statusCode = 405;
						res.end();
						return;
					}
					try {
						const body = readFileSync(
							fileURLToPath(
								new URL(
									"../../dist/local-browse-preview.json",
									import.meta.url,
								),
							),
						);
						if (body.length > 4194304) {
							res.statusCode = 413;
							res.end();
							return;
						}
						res.setHeader("Content-Type", "application/json; charset=utf-8");
						res.end(body);
					} catch {
						res.statusCode = 404;
						res.end();
					}
				});
			},
		},
	],
	server: {
		host: "127.0.0.1",
		port: 4173,
		strictPort: true,
		proxy: {
			"/v0.1/session": { target: "http://127.0.0.1:8789", changeOrigin: false },
			"/v0.1/events": { target: "http://127.0.0.1:8789", changeOrigin: false },
		},
	},
	build: {
		outDir: fileURLToPath(new URL("../../dist/a2ui-probe", import.meta.url)),
		emptyOutDir: true,
	},
});
