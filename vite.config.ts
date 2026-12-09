import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

/** The commit built (CI's GITHUB_SHA, else git), for the DIOG snapshot. */
function commit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12);
  try { return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "unknown"; }
}
const version: string = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;

// `base: "./"` keeps asset paths relative, so the build works from the
// GitHub Pages project path (/TowerDefense/) as well as any other folder.
// `__BUILD_ID__` stamps each build (or dev server start), so a battle
// snapshot is only resumed by the code that took it (`src/build-id.ts`).
// `__APP_VERSION__` and `__COMMIT__` name the code in the DIOG snapshot.
export default defineConfig({
  base: "./",
  server: { port: Number(process.env.PORT) || 5173 },
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)), __APP_VERSION__: JSON.stringify(version), __COMMIT__: JSON.stringify(commit()) },
});
