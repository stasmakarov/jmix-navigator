export const RESCAN_EXTENSIONS = new Set([
  '.java',
  '.xml',
  '.gradle',
  '.kts',
  '.properties',
  '.toml',
]);

export function shouldRescanOnSave(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  for (const ext of RESCAN_EXTENSIONS) {
    if (lower.endsWith(ext)) {
      return true;
    }
  }
  return false;
}