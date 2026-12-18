import path from 'node:path';

/** Longest-first prefixes for the resolved workspace root (slash variants). */
export function workspaceRootPrefixes(workspaceRoot: string): string[] {
  if (!workspaceRoot || workspaceRoot.length < 1) {
    return [];
  }

  const resolved = path.resolve(workspaceRoot);
  const forward = resolved.replace(/\\/g, '/');
  const backslash = resolved.replace(/\//g, '\\');
  const set = new Set<string>();

  for (const base of [resolved, forward, backslash]) {
    set.add(base);
    set.add(`${base}/`);
    set.add(`${base}\\`);
  }

  return [...set].sort((a, b) => b.length - a.length);
}

function relativeAfterRoot(suffix: string): string {
  const trimmed = suffix.replace(/^[/\\]+/, '');
  return trimmed.length === 0 ? '.' : trimmed;
}

/** Replace absolute workspace root occurrences in a single string. */
export function redactWorkspaceRootInString(text: string, prefixes: string[]): string {
  if (!text || prefixes.length === 0) {
    return text;
  }

  let out = text;
  for (const prefix of prefixes) {
    let searchFrom = 0;
    for (;;) {
      const idx = out.indexOf(prefix, searchFrom);
      if (idx === -1) {
        break;
      }

      const after = idx + prefix.length;
      const atBoundary =
        after === out.length || out[after] === '/' || out[after] === '\\';

      if (!atBoundary) {
        searchFrom = idx + 1;
        continue;
      }

      const replacement = relativeAfterRoot(out.slice(after));
      out = out.slice(0, idx) + replacement;
      searchFrom = idx + replacement.length;
    }
  }

  return out;
}

function redactDeep(value: unknown, prefixes: string[]): unknown {
  if (typeof value === 'string') {
    return redactWorkspaceRootInString(value, prefixes);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, prefixes));
  }

  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    out[key] = redactDeep(child, prefixes);
  }
  return out;
}

/** Deep-redact absolute workspace paths in tool payloads (structured + text). */
export function redactWorkspacePaths<T>(value: T, workspaceRoot: string): T {
  const prefixes = workspaceRootPrefixes(workspaceRoot);
  if (prefixes.length === 0) {
    return value;
  }
  return redactDeep(value, prefixes) as T;
}

/** True if `text` still contains any workspace root prefix variant. */
export function containsWorkspaceRoot(text: string, workspaceRoot: string): boolean {
  const prefixes = workspaceRootPrefixes(workspaceRoot);
  return prefixes.some((prefix) => text.includes(prefix));
}