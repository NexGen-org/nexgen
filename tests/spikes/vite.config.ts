import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	server: { host: "127.0.0.1", port: 4173, strictPort: true },
	build: {
		outDir: fileURLToPath(new URL("../../dist/a2ui-probe", import.meta.url)),
		emptyOutDir: true,
	},
});
