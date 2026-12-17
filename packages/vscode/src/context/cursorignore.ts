import fs from 'node:fs';
import path from 'node:path';

export interface CursorIgnoreRules {
  patterns: ParsedIgnorePattern[];
}

interface ParsedIgnorePattern {
  negated: boolean;
  regex: RegExp;
  /** Match basename only (no slash in pattern). */
  basenameOnly: boolean;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Simplified gitignore-style glob → RegExp (sufficient for `.cursorignore`). */
function globToRegExp(glob: string): RegExp {
  let anchored = false;
  let pattern = glob;
  if (pattern.startsWith('/')) {
    anchored = true;
    pattern = pattern.slice(1);
  }
  const basenameOnly = !pattern.includes('/');

  let re = '';
  let i = 0;
  while (i < pattern.length) {
    if (pattern[i] === '*' && pattern[i + 1] === '*') {
      if (pattern[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 3;
      } else {
        re += '.*';
        i += 2;
      }
      continue;
    }
    if (pattern[i] === '*') {
      re += '[^/]*';
      i += 1;
      continue;
    }
    if (pattern[i] === '?') {
      re += '[^/]';
      i += 1;
      continue;
    }
    re += escapeRegex(pattern[i]!);
    i += 1;
  }

  const dirPrefix = pattern.endsWith('/') && !pattern.endsWith('**/');
  const prefix = anchored ? '^' : '(?:^|.*/)';
  let suffix = basenameOnly ? '$' : '(?:$|/)';
  if (dirPrefix) {
    suffix = '.*$';
  }
  return new RegExp(`${prefix}${re}${suffix}`);
}

export function parseCursorIgnoreContent(content: string): CursorIgnoreRules {
  const patterns: ParsedIgnorePattern[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    let negated = false;
    let pat = line;
    if (pat.startsWith('!')) {
      negated = true;
      pat = pat.slice(1).trim();
    }
    if (!pat) {
      continue;
    }
    const basenameOnly = !pat.includes('/');
    patterns.push({
      negated,
      regex: globToRegExp(pat),
      basenameOnly,
    });
  }
  return { patterns };
}

export function loadCursorIgnoreRules(workspaceRoot: string): CursorIgnoreRules | undefined {
  const file = path.join(workspaceRoot, '.cursorignore');
  try {
    const content = fs.readFileSync(file, 'utf8');
    return parseCursorIgnoreContent(content);
  } catch {
    return undefined;
  }
}

export function isPathIgnored(repoRelativePath: string, rules: CursorIgnoreRules): boolean {
  const normalized = repoRelativePath.replace(/\\/g, '/').replace(/^\.\//, '');
  const base = path.basename(normalized);
  let ignored = false;

  for (const { negated, regex, basenameOnly } of rules.patterns) {
    const target = basenameOnly ? base : normalized;
    if (regex.test(target) || (!basenameOnly && regex.test(normalized))) {
      ignored = !negated;
    }
  }
  return ignored;
}