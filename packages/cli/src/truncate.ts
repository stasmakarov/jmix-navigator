const TRUNCATION_NOTE =
  '\n\n[... output truncated; increase --max-chars to see more ...]';

export function truncateOutput(
  text: string,
  maxChars: number | undefined,
): { text: string; truncated: boolean } {
  if (maxChars === undefined || text.length <= maxChars) {
    return { text, truncated: false };
  }

  const noteLength = TRUNCATION_NOTE.length;
  if (maxChars <= noteLength) {
    return { text: TRUNCATION_NOTE.trimStart(), truncated: true };
  }

  const bodyBudget = maxChars - noteLength;
  return { text: text.slice(0, bodyBudget) + TRUNCATION_NOTE, truncated: true };
}