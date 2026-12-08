/** Show a completed effect or the change offered by a rank. */
export function upgradeValues(current: string, next = current): string {
  return current === next ? `(${current})` : `(${current} --&gt; ${next})`;
}

/** Existing building stat summaries include several unchanged values. Keep
 * those for an owned card, but leave them out of a comparison. */
export function upgradeStats(current: string, next = current): string {
  if (current === next) return current ? upgradeValues(current) : "";
  const before = current.split(" · "), after = next.split(" · ");
  return upgradeValues(
    before.filter(value => value && !after.includes(value)).join(" · ") || "None",
    after.filter(value => value && !before.includes(value)).join(" · ") || "None",
  );
}
