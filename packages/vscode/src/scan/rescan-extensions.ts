export const WATCH_EXTENSIONS = new Set([
  '.java',
  '.xml',
  '.gradle',
  '.kts',
  '.properties',
  '.yml',
  '.yaml',
]);

export function shouldWatchPath(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  for (const ext of WATCH_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      return true;
    }
  }
  return false;
}