/** 1-based line number for the first line matching `key` as a YAML mapping key at any depth. */
export function lineForYamlKey(sourceText: string, key: string, searchFromLine = 1): number | undefined {
  const lines = sourceText.split(/\r\n|\n|\r/);
  const keyRe = new RegExp(`^\\s*${escapeRegExp(key)}\\s*:`);
  for (let i = searchFromLine - 1; i < lines.length; i++) {
    if (keyRe.test(lines[i] ?? '')) {
      return i + 1;
    }
  }
  return undefined;
}

/** 1-based line of a literal scalar value under an optional parent key. */
export function lineForYamlScalar(
  sourceText: string,
  value: string,
  parentKey?: string,
): number | undefined {
  const lines = sourceText.split(/\r\n|\n|\r/);
  let inParent = parentKey === undefined;
  const valuePattern = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const valueRe = new RegExp(`^\\s*-\\s*['"]?${valuePattern}['"]?\\s*$|^\\s*:\\s*['"]?${valuePattern}['"]?\\s*$`);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (parentKey) {
      const parentRe = new RegExp(`^\\s*${escapeRegExp(parentKey)}\\s*:`);
      if (parentRe.test(line)) {
        inParent = true;
        continue;
      }
      if (inParent && /^\S/.test(line) && !/^\s*-/.test(line)) {
        inParent = false;
      }
    }
    if (inParent && valueRe.test(line)) {
      return i + 1;
    }
  }
  return undefined;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}