/** Normalize repo-relative file to POSIX segments for `Uri.joinPath`. */
export function normalizeRepoRelativeFile(file: string): string {
  const normalized = file.replace(/\\/g, '/');
  const segments = normalized.split('/').filter((s) => s.length > 0 && s !== '.');
  return segments.join('/');
}

export function toUriJoinSegments(file: string): string[] {
  const posix = normalizeRepoRelativeFile(file);
  if (!posix) {
    return [];
  }
  return posix.split('/');
}

/** Convert 1-based line to 0-based editor position line, clamped at 0. */
export function editorLineFromOneBased(line: number): number {
  return Math.max(0, line - 1);
}