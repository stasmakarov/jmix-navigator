import path from 'node:path';

/** Longest-first prefixes for the resolved workspace root (slash variants). */
export function workspaceRootPrefixes(workspaceRoot: string): string[] {
  if (!workspaceRoot || workspaceRoot.length < 1) {
    return [];
  }

  const resolved = path.resolve(workspaceRoot);
  // Also keep the root as given: on Windows path.resolve('/tmp/ws') becomes
  // 'D:\tmp\ws', which would not match POSIX-style paths in payloads.
  const given = workspaceRoot.replace(/[/\\]+$/, '') || workspaceRoot;
  const forward = resolved.replace(/\\/g, '/');
  const backslash = resolved.replace(/\//g, '\\');
  const set = new Set<string>();

  const givenForward = given.replace(/\\/g, '/');
  const givenBackslash = given.replace(/\//g, '\\');
  for (const base of [resolved, forward, backslash, given, givenForward, givenBackslash]) {
    set.add(base);
    set.add(`${base}/`);
    set.add(`${base}\\`);
  }

  return [...set].sort((a, b) => b.length - a.length);
}

/** Distinct root paths without trailing separators, longest first. */
function workspaceRootBases(workspaceRoot: string): string[] {
  const prefixes = workspaceRootPrefixes(workspaceRoot);
  const bases = new Set<string>();
  for (const prefix of prefixes) {
    bases.add(prefix.replace(/[/\\]+$/, ''));
  }
  return [...bases].sort((a, b) => b.length - a.length);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Characters that may follow a bare workspace root (not a path continuation). */
const BARE_ROOT_BOUNDARY_RE = /[\s"'(),.;:!?\]\\}:`\n]/;

/** True when `ch` ends a bare-root match (root not followed by a path segment). */
function isBareRootBoundaryChar(ch: string | undefined): boolean {
  if (ch === undefined) {
    return true;
  }
  return BARE_ROOT_BOUNDARY_RE.test(ch);
}

function redactForBaseRoot(text: string, baseRoot: string): string {
  if (!baseRoot) {
    return text;
  }

  const escaped = escapeRegExp(baseRoot);

  // prefix + exactly one path separator: remove both, keep remainder of string.
  const withSep = new RegExp(`${escaped}([/\\\\])`, 'g');
  let out = text.replace(withSep, '');

  // Bare prefix at boundary: replace with "."
  const bare = new RegExp(
    `${escaped}(?=($|[\\s"'(),.;:!?\\]\\}:\\u0060\\n]))`,
    'g',
  );
  out = out.replace(bare, '.');

  return out;
}

/** Replace absolute workspace root occurrences in a single string. */
export function redactWorkspaceRootInString(
  text: string,
  prefixesOrRoot: string[] | string,
): string {
  if (!text) {
    return text;
  }

  const bases =
    typeof prefixesOrRoot === 'string'
      ? workspaceRootBases(prefixesOrRoot)
      : [...new Set(prefixesOrRoot.map((p) => p.replace(/[/\\]+$/, '')))].sort(
          (a, b) => b.length - a.length,
        );

  if (bases.length === 0) {
    return text;
  }

  let out = text;
  for (const base of bases) {
    out = redactForBaseRoot(out, base);
  }
  return out;
}

function redactDeep(value: unknown, workspaceRoot: string): unknown {
  if (typeof value === 'string') {
    return redactWorkspaceRootInString(value, workspaceRoot);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactDeep(item, workspaceRoot));
  }

  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    out[key] = redactDeep(child, workspaceRoot);
  }
  return out;
}

/** Deep-redact absolute workspace paths in tool payloads (structured + text). */
export function redactWorkspacePaths<T>(value: T, workspaceRoot: string): T {
  if (!workspaceRoot || workspaceRoot.length < 1) {
    return value;
  }
  return redactDeep(value, workspaceRoot) as T;
}

/** True if `text` still contains the workspace root at a path boundary. */
export function containsWorkspaceRoot(text: string, workspaceRoot: string): boolean {
  const bases = workspaceRootBases(workspaceRoot);
  for (const base of bases) {
    let searchFrom = 0;
    for (;;) {
      const idx = text.indexOf(base, searchFrom);
      if (idx === -1) {
        break;
      }
      const after = idx + base.length;
      const next = text[after];
      if (next === '/' || next === '\\' || isBareRootBoundaryChar(next)) {
        return true;
      }
      searchFrom = idx + 1;
    }
  }
  return false;
}