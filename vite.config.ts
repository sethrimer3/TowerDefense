import { defineConfig } from "vite";

// `base: "./"` keeps asset paths relative, so the build works from the
// GitHub Pages project path (/TowerDefense/) as well as any other folder.
// `__BUILD_ID__` stamps each build (or dev server start), so a battle
// snapshot is only resumed by the code that took it (`src/build-id.ts`).
export default defineConfig({
  base: "./",
  server: { port: Number(process.env.PORT) || 5173 },
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
});
