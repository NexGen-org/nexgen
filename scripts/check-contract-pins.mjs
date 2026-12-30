import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const pins = JSON.parse(
	readFileSync(new URL("../config/contract-pins.json", import.meta.url)),
);
for (const kind of ["specification", "a2ui"]) {
	const path = `.contracts/${kind}`;
	const sha = execFileSync("git", ["-C", path, "rev-parse", "HEAD"], {
		encoding: "utf8",
	}).trim();
	if (sha !== pins[kind].commit) throw new Error(`Unexpected ${kind} commit`);
	const changes = execFileSync(
		"git",
		["-C", path, "status", "--porcelain", "--untracked-files=all"],
		{ encoding: "utf8" },
	).trim();
	if (changes) throw new Error(`Dirty ${kind} checkout`);
}
for (const [path, digest] of Object.entries(pins.a2ui.files)) {
	const hash = createHash("sha256")
		.update(readFileSync(`.contracts/a2ui/${path}`))
		.digest("hex");
	if (hash !== digest) throw new Error(`A2UI digest mismatch: ${path}`);
}
console.log("Pinned contract checkouts and A2UI digests verified");
