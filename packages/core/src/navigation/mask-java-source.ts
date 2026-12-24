/**
 * Mask comments and string literals so navigation regexes do not match dead code.
 * Replaced characters are spaces (same length) so match indices map to the original source.
 */
export function maskJavaSourceForNavigationScan(source: string): string {
  const chars = [...source];
  let i = 0;
  const n = chars.length;

  const blank = (from: number, to: number) => {
    for (let j = from; j < to; j++) {
      if (chars[j] !== '\n' && chars[j] !== '\r') {
        chars[j] = ' ';
      }
    }
  };

  while (i < n) {
    const ch = chars[i]!;
    const next = chars[i + 1];

    if (ch === '/' && next === '/') {
      const start = i;
      i += 2;
      while (i < n && chars[i] !== '\n') {
        i++;
      }
      blank(start, i);
      continue;
    }

    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < n - 1 && !(chars[i] === '*' && chars[i + 1] === '/')) {
        i++;
      }
      i = Math.min(n, i + 2);
      blank(start, i);
      continue;
    }

    if (ch === '"' && next === '"' && chars[i + 2] === '"') {
      const start = i;
      i += 3;
      while (i < n - 2 && !(chars[i] === '"' && chars[i + 1] === '"' && chars[i + 2] === '"')) {
        i++;
      }
      i = Math.min(n, i + 3);
      blank(start + 3, Math.max(start + 3, i - 3));
      continue;
    }

    if (ch === '"') {
      i++;
      while (i < n) {
        if (chars[i] === '\\' && i + 1 < n) {
          blank(i, i + 2);
          i += 2;
          continue;
        }
        if (chars[i] === '"') {
          i++;
          break;
        }
        blank(i, i + 1);
        i++;
      }
      continue;
    }

    if (ch === "'") {
      i++;
      while (i < n) {
        if (chars[i] === '\\' && i + 1 < n) {
          blank(i, i + 2);
          i += 2;
          continue;
        }
        if (chars[i] === "'") {
          i++;
          break;
        }
        blank(i, i + 1);
        i++;
      }
      continue;
    }

    i++;
  }

  return chars.join('');
}