export function lineSnippet(source: string, line: number, radius = 0): string {
  const lines = source.split(/\r?\n/);
  const idx = Math.max(0, line - 1);
  const start = Math.max(0, idx - radius);
  const end = Math.min(lines.length, idx + radius + 1);
  return lines.slice(start, end).join('\n').trim();
}

export function lineNumberAt(source: string, index: number): number {
  return source.slice(0, index).split('\n').length;
}

/** Slice from `startIdx` through balanced parentheses if the next non-ws char is `(`. */
export function extractBalancedCall(source: string, startIdx: number, maxLen = 4000): string {
  let i = startIdx;
  const limit = Math.min(source.length, startIdx + maxLen);
  while (i < limit && source[i] !== '(') {
    i++;
  }
  if (i >= limit || source[i] !== '(') {
    return source.slice(startIdx, Math.min(source.length, startIdx + 400));
  }
  let depth = 0;
  const begin = startIdx;
  for (; i < limit; i++) {
    const ch = source[i];
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) {
        i++;
        break;
      }
    }
  }
  let end = i;
  while (end < limit && /[.\w]/.test(source[end]!)) {
    end++;
  }
  return source.slice(begin, end);
}