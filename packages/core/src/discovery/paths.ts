import path from 'node:path';

/** Normalize any path segment to POSIX `/` (for stable ids and DTO paths). */
export function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

/**
 * Convert an absolute path under `workspaceRoot` to a repo-relative POSIX path.
 * If `absolutePath` is not under `workspaceRoot`, returns POSIX `absolutePath` unchanged.
 */
export function toRepoRelativePath(absolutePath: string, workspaceRoot: string): string {
  const normalizedRoot = path.resolve(workspaceRoot);
  const normalizedAbs = path.resolve(absolutePath);
  const rel = path.relative(normalizedRoot, normalizedAbs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return toPosixPath(normalizedAbs);
  }
  return toPosixPath(rel);
}

export function isPathInsideWorkspace(absolutePath: string, workspaceRoot: string): boolean {
  const normalizedRoot = path.resolve(workspaceRoot);
  const normalizedAbs = path.resolve(absolutePath);
  const rel = path.relative(normalizedRoot, normalizedAbs);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}