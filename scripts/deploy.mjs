// Copy the built plugin into the vault's plugin folder.
// Override the destination with CONCEPT_MAPPER_PLUGIN_DIR if the vault moves.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const dest =
  process.env.CONCEPT_MAPPER_PLUGIN_DIR ??
  join(
    process.env.HOME ?? "",
    "Documents/orak_iii/.obsidian/plugins/concept-mapper",
  );

const files = ["main.js", "manifest.json", "styles.css"];

const missing = files.filter((f) => !existsSync(join(repo, f)));
if (missing.length > 0) {
  console.error(`✗ missing build output: ${missing.join(", ")}`);
  console.error("  run `npm run build` first");
  process.exit(1);
}

mkdirSync(dest, { recursive: true });
for (const f of files) {
  copyFileSync(join(repo, f), join(dest, f));
}

console.log(`→ deployed ${files.join(", ")} to ${dest}`);
console.log("  reload Obsidian (or toggle the plugin off/on) to pick it up");
