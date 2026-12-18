import path from 'node:path';

/**
 * Executable used to spawn the bundled stdio MCP server.
 *
 * VS Code's MCP docs allow Node-based servers to use `process.execPath` when it
 * is the editor's Node runtime. Electron app binaries (`Code`, `Cursor`, …) cannot
 * execute `.js` entrypoints, so we fall back to `node` on PATH.
 */
export function resolveMcpNodeCommand(execPath: string = process.execPath): string {
  // Accept both separators so Windows paths are recognized on any host.
  const base = path.win32.basename(path.posix.basename(execPath)).toLowerCase();
  if (base === 'node' || base === 'node.exe' || base === 'nodejs' || base === 'nodejs.exe') {
    return execPath;
  }
  // Anything else (Electron `Code`/`Cursor` binaries, other runtimes) cannot be
  // relied on to execute a .js entrypoint: use `node` from PATH.
  return 'node';
}