import { describe, expect, it } from 'vitest';

import { resolveMcpNodeCommand } from '../src/mcp/node-command.js';

describe('resolveMcpNodeCommand', () => {
  it('uses execPath when basename is node', () => {
    expect(resolveMcpNodeCommand('/usr/local/bin/node')).toBe('/usr/local/bin/node');
    expect(resolveMcpNodeCommand('C:\\Program Files\\nodejs\\node.exe')).toBe(
      'C:\\Program Files\\nodejs\\node.exe',
    );
  });

  it('falls back to node for Electron editor binaries', () => {
    expect(resolveMcpNodeCommand('/Applications/Cursor.app/Contents/MacOS/Cursor')).toBe('node');
    expect(resolveMcpNodeCommand('/usr/share/code/code')).toBe('node');
  });

  it('falls back to node for any non-Node executable', () => {
    expect(resolveMcpNodeCommand('/opt/bun/bin/bun')).toBe('node');
    expect(resolveMcpNodeCommand('/usr/share/cursor/cursor')).toBe('node');
  });
});
