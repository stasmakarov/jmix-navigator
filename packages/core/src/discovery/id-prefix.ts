/** Pattern for Jmix-style module prefixes: `ferventa_`, `app_common_`, etc. */
const PREFIX_RE = /^([a-z][a-z0-9-]*)_/i;

/**
 * When a single `prefix_` dominates entity/view ids, return it (including trailing `_`).
 */
export function detectDominantIdPrefix(ids: string[]): string | undefined {
  const counts = new Map<string, number>();
  let totalWithPrefix = 0;

  for (const id of ids) {
    const m = id.match(PREFIX_RE);
    if (!m?.[1]) {
      continue;
    }
    const prefix = `${m[1]}_`;
    counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
    totalWithPrefix += 1;
  }

  if (counts.size === 0) {
    return undefined;
  }

  let bestPrefix: string | undefined;
  let bestCount = 0;
  for (const [prefix, count] of counts) {
    if (count > bestCount) {
      bestCount = count;
      bestPrefix = prefix;
    }
  }

  if (!bestPrefix) {
    return undefined;
  }

  const majority = bestCount >= Math.max(2, Math.ceil(totalWithPrefix * 0.5));
  return majority ? bestPrefix : undefined;
}

export function stripIdPrefixForDisplay(id: string, dominantPrefix: string | undefined): string {
  if (!dominantPrefix) {
    return id;
  }
  if (!id.startsWith(dominantPrefix)) {
    return id;
  }
  return id.slice(dominantPrefix.length);
}