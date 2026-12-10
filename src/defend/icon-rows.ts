/** Hand-drawn board icons: for a badge id, `ICON_PX` rows of `ICON_PX`
 * characters, "#" the icon's colour and "." empty (no outline: the loader
 * adds it). An id listed here replaces the icon traced from its badge's
 * shapes (`badge-art.ts`'s `boardIconPixels`); `colour` overrides the
 * traced colour (0xRRGGBB). */
export const ICON_ROWS: Record<string, { rows: readonly string[]; colour?: number }> = {};
