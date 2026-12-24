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

function extendFluentChain(source: string, end: number, limit: number): number {
  let pos = end;
  for (;;) {
    while (pos < limit && /\s/.test(source[pos]!)) {
      pos++;
    }
    if (pos >= limit || source[pos] !== '.') {
      break;
    }
    pos++;
    while (pos < limit && /[\w]/.test(source[pos]!)) {
      pos++;
    }
    while (pos < limit && /\s/.test(source[pos]!)) {
      pos++;
    }
    if (pos < limit && source[pos] === '(') {
      let depth = 0;
      for (; pos < limit; pos++) {
        const ch = source[pos]!;
        if (ch === '(') {
          depth++;
        } else if (ch === ')') {
          depth--;
          if (depth === 0) {
            pos++;
            break;
          }
        }
      }
      continue;
    }
    while (pos < limit && /[\s.\w]/.test(source[pos]!)) {
      pos++;
    }
    break;
  }
  return pos;
}

/**
 * Extract a fluent call chain starting at `startIdx` (e.g. `viewNavigators` / `UI`).
 * When `matchLength` is set, the balanced segment starts at the `(` ending the regex match (e.g. `navigate(`).
 */
export function extractBalancedCall(
  source: string,
  startIdx: number,
  matchLength?: number,
  maxLen = 4000,
): string {
  const limit = Math.min(source.length, startIdx + maxLen);
  let parenIdx = startIdx;
  if (matchLength !== undefined && matchLength > 0) {
    parenIdx = startIdx + matchLength - 1;
    while (parenIdx > startIdx && source[parenIdx] !== '(') {
      parenIdx--;
    }
  } else {
    while (parenIdx < limit && source[parenIdx] !== '(') {
      parenIdx++;
    }
  }
  if (parenIdx >= limit || source[parenIdx] !== '(') {
    return source.slice(startIdx, Math.min(source.length, startIdx + 400));
  }

  let depth = 0;
  let i = parenIdx;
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
  const end = extendFluentChain(source, i, limit);
  return source.slice(startIdx, end);
}