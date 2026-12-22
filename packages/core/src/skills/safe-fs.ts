import fs from 'node:fs';
import path from 'node:path';

import { isPathIgnored, type CursorIgnoreRules } from '../context/cursorignore.js';
import { toPosixPath, toRepoRelativePath } from '../discovery/paths.js';

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.pdf',
  '.zip',
  '.gz',
  '.tgz',
  '.jar',
  '.war',
  '.class',
  '.wasm',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.mp3',
  '.mp4',
  '.mov',
  '.7z',
]);

export function resolveWorkspaceRoot(workspaceRoot: string): string {
  const resolved = path.resolve(workspaceRoot);
  try {
    return fs.realpathSync(resolved);
  } catch {
    return resolved;
  }
}

/** Workspace-relative POSIX path, or `null` when `absolutePath` is outside the workspace. */
export function toSafeWorkspaceRelative(
  absolutePath: string,
  workspaceRoot: string,
): string | null {
  const rel = toRepoRelativePath(absolutePath, workspaceRoot);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || rel.includes('\0')) {
    return null;
  }
  return rel;
}

export function isInsideDirectory(absolutePath: string, directory: string): boolean {
  const rel = path.relative(directory, absolutePath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function isStrictlyInsideDirectory(absolutePath: string, directory: string): boolean {
  const rel = path.relative(directory, absolutePath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function realpathIfExists(absolutePath: string): string | null {
  try {
    return fs.realpathSync(absolutePath);
  } catch {
    return null;
  }
}

export function isHiddenName(name: string): boolean {
  return name.startsWith('.') || name.startsWith('._');
}

export function isIgnoredRelative(
  repoRelativePath: string,
  rules: CursorIgnoreRules | undefined,
): boolean {
  if (!rules) {
    return false;
  }
  return (
    isPathIgnored(repoRelativePath, rules) ||
    isPathIgnored(`${repoRelativePath.replace(/\/+$/, '')}/`, rules)
  );
}

/**
 * True when either the logical workspace path or the resolved real path is
 * outside the workspace or matched by `.cursorignore`.
 */
export function isIgnoredLogicalOrReal(
  logicalAbs: string,
  realAbs: string,
  workspaceReal: string,
  rules: CursorIgnoreRules | undefined,
): boolean {
  const logicalRel = toSafeWorkspaceRelative(logicalAbs, workspaceReal);
  const realRel = toSafeWorkspaceRelative(realAbs, workspaceReal);
  if (!logicalRel || !realRel) {
    return true;
  }
  return isIgnoredRelative(logicalRel, rules) || isIgnoredRelative(realRel, rules);
}

/**
 * Walk from `rootAbs` through `relativePosix` and reject if any logical or
 * resolved segment is ignored.
 */
export function isIgnoredPathChain(
  rootAbs: string,
  relativePosix: string,
  workspaceReal: string,
  rules: CursorIgnoreRules | undefined,
): boolean {
  const parts = relativePosix.split('/').filter((part) => part.length > 0);
  let current = rootAbs;
  const rootReal = realpathIfExists(rootAbs);
  if (!rootReal || isIgnoredLogicalOrReal(rootAbs, rootReal, workspaceReal, rules)) {
    return true;
  }
  for (const part of parts) {
    current = path.join(current, part);
    const real = realpathIfExists(current);
    if (!real || isIgnoredLogicalOrReal(current, real, workspaceReal, rules)) {
      return true;
    }
  }
  return false;
}

function looksBinaryByExtension(filePath: string): boolean {
  return BINARY_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

export function isBinaryFile(absolutePath: string): boolean {
  if (looksBinaryByExtension(absolutePath)) {
    return true;
  }
  let fd: number | undefined;
  try {
    fd = fs.openSync(absolutePath, 'r');
    const buf = Buffer.alloc(8192);
    const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
    for (let i = 0; i < bytes; i += 1) {
      if (buf[i] === 0) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  } finally {
    if (fd !== undefined) {
      fs.closeSync(fd);
    }
  }
}

export function readUtf8File(absolutePath: string): string | null {
  try {
    return fs.readFileSync(absolutePath, 'utf8');
  } catch {
    return null;
  }
}

export function listDirNames(absoluteDir: string): string[] {
  try {
    return fs.readdirSync(absoluteDir).sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export function skillRelativePosix(skillDirReal: string, fileReal: string): string | null {
  const rel = path.relative(skillDirReal, fileReal);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return toPosixPath(rel);
}

/**
 * Resolve `candidate` and require the real path to stay inside `confineDirReal`
 * and the workspace. Returns the real path or `null`.
 */
export function resolveConfinedRealPath(
  candidateAbs: string,
  confineDirReal: string,
  workspaceReal: string,
): string | null {
  const real = realpathIfExists(candidateAbs);
  if (!real) {
    return null;
  }
  if (!isInsideDirectory(real, workspaceReal)) {
    return null;
  }
  if (!isInsideDirectory(real, confineDirReal)) {
    return null;
  }
  return real;
}

export function isSafeSkillSlug(id: string): boolean {
  if (!id || id === '.' || id === '..') {
    return false;
  }
  if (id.includes('/') || id.includes('\\') || id.includes('\0')) {
    return false;
  }
  if (id.includes('..')) {
    return false;
  }
  return true;
}

/** Reject absolute paths, traversal, and empty/NUL segments in a skill-relative file path. */
export function normalizeSkillRelativeFile(file: string): string | null {
  const trimmed = file.trim();
  if (!trimmed || trimmed.includes('\0')) {
    return null;
  }
  if (path.isAbsolute(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed)) {
    return null;
  }
  const posix = toPosixPath(trimmed).replace(/^\.\//, '');
  if (!posix || posix.startsWith('/') || posix.startsWith('../') || posix === '..') {
    return null;
  }
  const parts = posix.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    return null;
  }
  if (parts.some((part) => isHiddenName(part))) {
    return null;
  }
  return posix;
}
