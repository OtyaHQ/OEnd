import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const output = resolve(root, "dist");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(resolve(root, "index.html"), resolve(output, "index.html"));
await cp(resolve(root, "oweb.config.js"), resolve(output, "oweb.config.js"));
// Worker entrypoints and server-only session modules belong in the Worker bundle,
// never in publicly served static assets. Keep the browser asset list explicit.
await mkdir(resolve(output, "src"), { recursive: true });
for (const file of ["config.js", "main.js", "styles.css"]) {
  await cp(resolve(root, "src", file), resolve(output, "src", file));
}
await cp(resolve(root, "public"), output, { recursive: true });

console.log("Opoint browser workspace package built at dist/. No cloud resources were created.");
