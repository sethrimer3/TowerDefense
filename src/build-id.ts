/** This build's stamp, set by `vite.config.ts` (`"dev"` where nothing set
 * it, as in the Node tests). Battle snapshots keep it, so one is only ever
 * resumed by the very code that took it. */
declare const __BUILD_ID__: string | undefined;
export const BUILD_ID: string = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";

declare const __APP_VERSION__: string | undefined;
declare const __COMMIT__: string | undefined;
/** package.json's version and the commit built, for the DIOG snapshot. */
export const APP_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
export const COMMIT: string = typeof __COMMIT__ === "string" ? __COMMIT__ : "dev";
