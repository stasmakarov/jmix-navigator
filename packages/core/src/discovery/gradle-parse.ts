/** Lightweight Gradle settings/build text helpers (no Gradle execution). */

export function extractQuotedStrings(fragment: string): string[] {
  const values: string[] = [];
  const re = /['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragment)) !== null) {
    values.push(m[1]);
  }
  return values;
}

/**
 * Parse `include 'a', "b"` / `include(":a", ":b")` project paths.
 * Returns Gradle paths with leading `:` (e.g. `:app`).
 */
export function parseIncludeProjects(settingsText: string): string[] {
  const paths = new Set<string>();
  const includeRe = /\binclude(?!Build)\s*\(?([^;\n]+)/g;
  let block: RegExpExecArray | null;
  while ((block = includeRe.exec(settingsText)) !== null) {
    const fragment = block[1];
    const quoted = extractQuotedStrings(fragment);
    if (quoted.length > 0) {
      for (const q of quoted) {
        paths.add(normalizeGradleProjectPath(q));
      }
      continue;
    }
    const tokens = fragment
      .replace(/\)/g, '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    for (const token of tokens) {
      const cleaned = token.replace(/^:/, '').trim();
      if (cleaned) {
        paths.add(normalizeGradleProjectPath(cleaned));
      }
    }
  }
  return [...paths];
}

export function normalizeGradleProjectPath(raw: string): string {
  const t = raw.trim();
  if (t.startsWith(':')) {
    return t;
  }
  return `:${t.replace(/\//g, ':')}`;
}

/** `includeBuild 'foo'` / `includeBuild("../other")` literals. */
export function parseIncludeBuilds(settingsText: string): string[] {
  const paths: string[] = [];
  const re = /\bincludeBuild\s*\(?\s*['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(settingsText)) !== null) {
    paths.push(m[1]);
  }
  return paths;
}

export function defaultProjectDirectory(projectPath: string): string {
  const name = projectPath.startsWith(':') ? projectPath.slice(1) : projectPath;
  if (!name) {
    return '.';
  }
  return name.replace(/:/g, '/');
}