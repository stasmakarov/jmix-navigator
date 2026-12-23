import path from 'node:path';

import { isPathIgnored, type CursorIgnoreRules } from '../context/cursorignore.js';
import { normalizeWorkspaceRelativePath } from '../modules/module-paths.js';

export interface PathValidationResult {
  ok: boolean;
  normalized?: string;
  reason?: string;
}

/** Workspace-relative POSIX path: no absolute segments, no `..` traversal. */
export function validateWorkspaceRelativePosixPath(repoRelative: string): PathValidationResult {
  const raw = repoRelative.trim();
  if (!raw) {
    return { ok: false, reason: 'path is empty' };
  }
  if (path.isAbsolute(raw) || /^[a-zA-Z]:[\\/]/.test(raw)) {
    return { ok: false, reason: 'absolute paths are not allowed' };
  }
  const posix = normalizeWorkspaceRelativePath(raw);
  const segments = posix.split('/').filter((s) => s.length > 0);
  if (segments.some((s) => s === '..')) {
    return { ok: false, reason: 'path traversal (`..`) is not allowed' };
  }
  if (posix.includes('\\')) {
    return { ok: false, reason: 'path must use POSIX `/` separators' };
  }
  return { ok: true, normalized: posix };
}

export function validateDocsPath(
  repoRelative: string,
  cursorIgnore?: CursorIgnoreRules,
): PathValidationResult {
  const base = validateWorkspaceRelativePosixPath(repoRelative);
  if (!base.ok) {
    return base;
  }
  if (cursorIgnore && isPathIgnored(base.normalized!, cursorIgnore)) {
    return { ok: false, reason: 'path matches `.cursorignore` and cannot be referenced from arch config' };
  }
  return base;
}