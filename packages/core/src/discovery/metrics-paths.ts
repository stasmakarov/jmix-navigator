import { readFileSync } from 'node:fs';
import path from 'node:path';

import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';

export type PathIgnoreFn = (repoRelativePath: string) => boolean;

export function buildPathIgnoreFn(
  workspaceRoot: string,
  respectCursorIgnore: boolean,
): PathIgnoreFn {
  if (!respectCursorIgnore) {
    return () => false;
  }
  const rules = loadCursorIgnoreRules(workspaceRoot);
  if (!rules) {
    return () => false;
  }
  return (repoRelativePath: string) =>
    isPathIgnored(normalizeWorkspaceRelativePath(repoRelativePath), rules);
}

export function countSourceLines(
  workspaceRoot: string,
  repoRelativePath: string | undefined,
  isIgnored: PathIgnoreFn,
): number {
  if (!repoRelativePath) {
    return 0;
  }
  const rel = normalizeWorkspaceRelativePath(repoRelativePath);
  if (isIgnored(rel)) {
    return 0;
  }
  try {
    const text = readFileSync(path.join(workspaceRoot, rel), 'utf8');
    if (text.length === 0) {
      return 0;
    }
    return text.split(/\r?\n/).length;
  } catch {
    return 0;
  }
}

export function readSourceText(
  workspaceRoot: string,
  repoRelativePath: string | undefined,
  isIgnored: PathIgnoreFn,
): string | undefined {
  if (!repoRelativePath) {
    return undefined;
  }
  const rel = normalizeWorkspaceRelativePath(repoRelativePath);
  if (isIgnored(rel)) {
    return undefined;
  }
  try {
    return readFileSync(path.join(workspaceRoot, rel), 'utf8');
  } catch {
    return undefined;
  }
}