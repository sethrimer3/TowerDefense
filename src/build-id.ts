/** This build's stamp, set by `vite.config.ts` (`"dev"` where nothing set
 * it, as in the Node tests). Battle snapshots keep it, so one is only ever
 * resumed by the very code that took it. */
declare const __BUILD_ID__: string | undefined;
export const BUILD_ID: string = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";
