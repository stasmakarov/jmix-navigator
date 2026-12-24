import { existsSync, readFileSync, realpathSync } from 'node:fs';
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

function validateRepoRelativePath(repoRelativePath: string): string | null {
  const posix = normalizeWorkspaceRelativePath(repoRelativePath);
  if (path.isAbsolute(posix) || /^[a-zA-Z]:[\\/]/.test(posix)) {
    return null;
  }
  const segments = posix.split('/').filter((s) => s.length > 0);
  if (segments.some((s) => s === '..')) {
    return null;
  }
  return posix;
}

/**
 * Resolve a repo-relative path to an absolute path strictly inside {@link projectRoot}.
 * Uses `realpathSync` when the target exists so symlink escape is rejected.
 */
export function resolvePathUnderProjectRoot(
  projectRoot: string,
  repoRelativePath: string | undefined,
): string | null {
  if (!repoRelativePath) {
    return null;
  }
  const rel = validateRepoRelativePath(repoRelativePath);
  if (!rel) {
    return null;
  }
  const rootResolved = path.resolve(projectRoot);
  const candidate = path.resolve(rootResolved, rel);
  const relToRoot = path.relative(rootResolved, candidate);
  if (relToRoot.startsWith('..') || path.isAbsolute(relToRoot)) {
    return null;
  }
  try {
    const rootReal = realpathSync(rootResolved);
    const targetReal = existsSync(candidate) ? realpathSync(candidate) : candidate;
    const relReal = path.relative(rootReal, targetReal);
    if (relReal.startsWith('..') || path.isAbsolute(relReal)) {
      return null;
    }
    return targetReal;
  } catch {
    return null;
  }
}

export function countSourceLines(
  workspaceRoot: string,
  repoRelativePath: string | undefined,
  isIgnored: PathIgnoreFn,
): number {
  const rel = repoRelativePath ? normalizeWorkspaceRelativePath(repoRelativePath) : undefined;
  if (!rel || isIgnored(rel)) {
    return 0;
  }
  const abs = resolvePathUnderProjectRoot(workspaceRoot, rel);
  if (!abs) {
    return 0;
  }
  try {
    const text = readFileSync(abs, 'utf8');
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
  const rel = repoRelativePath ? normalizeWorkspaceRelativePath(repoRelativePath) : undefined;
  if (!rel || isIgnored(rel)) {
    return undefined;
  }
  const abs = resolvePathUnderProjectRoot(workspaceRoot, rel);
  if (!abs) {
    return undefined;
  }
  try {
    return readFileSync(abs, 'utf8');
  } catch {
    return undefined;
  }
}