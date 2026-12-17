/** Shared generic bracket helper (also used by java-types for collections). */
export function extractBalancedGenerics(type: string, openIdx: number): string | undefined {
  let depth = 0;
  for (let i = openIdx; i < type.length; i++) {
    const ch = type[i];
    if (ch === '<') {
      depth++;
    } else if (ch === '>') {
      depth--;
      if (depth === 0) {
        return type.slice(openIdx + 1, i);
      }
    }
  }
  return undefined;
}