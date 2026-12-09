/** A building's Knowledge path on its face: the path look its building's
 * icon takes (`PATH_LOOKS`) and its rank for its badge. Shared by Tiles, the
 * Study and Defend. */
import type { PathId } from "../knowledge-paths.ts";
import { artLook } from "../defend/tower-art.ts";
import { paintPathIcon } from "./path-icons.ts";
import { paintSkillIcons } from "./skill-icons.ts";

/** ` data-look="…"` for `kind`'s icon wearing `path`, when the path has a
 * look, and ` data-rank="…"` at `rank`, for its badge. */
export function pathLook(kind: string, path?: PathId, rank = 0): string {
  const look = artLook(kind, path);
  return (look ? ` data-look="${look}"` : "") + (rank ? ` data-rank="${rank}"` : "");
}

/** Paints every path icon (`data-path-icon="icon:hue"`) under `root`, and
 * every skill icon (`data-skill-icon`). */
export function paintPathIcons(root: ParentNode) {
  root.querySelectorAll<HTMLCanvasElement>("canvas[data-path-icon]").forEach((c) => {
    const [icon, hue] = c.dataset.pathIcon!.split(":");
    paintPathIcon(c, icon as never, hue as never);
  });
  paintSkillIcons(root);
}
