import path from 'node:path';

/**
 * Executable used to spawn the bundled stdio MCP server.
 *
 * VS Code's MCP docs allow Node-based servers to use `process.execPath` when it
 * is the editor's Node runtime. Electron app binaries (`Code`, `Cursor`, …) cannot
 * execute `.js` entrypoints, so we fall back to `node` on PATH.
 */
export function resolveMcpNodeCommand(execPath: string = process.execPath): string {
  const base = path.basename(execPath).toLowerCase();
  if (base === 'node' || base === 'node.exe' || base === 'nodejs' || base === 'nodejs.exe') {
    return execPath;
  }
  const electronLike =
    base.includes('electron') ||
    base === 'code' ||
    base === 'code.exe' ||
    base === 'cursor' ||
    base === 'cursor.exe' ||
    base.includes('code helper') ||
    base.includes('cursor helper');
  if (electronLike) {
    return 'node';
  }
  // Extension host on some builds may expose a nonstandard name that is still Node.
  if (typeof process.versions.node === 'string' && !process.versions.electron) {
    return execPath;
  }
  return 'node';
}