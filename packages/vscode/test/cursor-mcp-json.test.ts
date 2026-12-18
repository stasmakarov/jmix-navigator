import { describe, expect, it } from 'vitest';

import {
  jmixMcpJsonArgsForWorkspace,
  mergeJmixNavigatorIntoMcpJson,
  parseCursorMcpJson,
} from '../src/mcp/cursor-mcp-json.js';

describe('parseCursorMcpJson', () => {
  it('accepts empty content', () => {
    expect(parseCursorMcpJson('')).toEqual({ ok: true, value: {} });
  });

  it('rejects non-object root', () => {
    const r = parseCursorMcpJson('[]');
    expect(r.ok).toBe(false);
  });

  it('rejects malformed JSON', () => {
    const r = parseCursorMcpJson('{not-json');
    expect(r.ok).toBe(false);
  });
});

describe('mergeJmixNavigatorIntoMcpJson', () => {
  const entry = { command: 'node', args: jmixMcpJsonArgsForWorkspace('/ext/dist/mcp-server/cli.js') };

  it('creates mcpServers when missing', () => {
    const r = mergeJmixNavigatorIntoMcpJson(undefined, entry);
    expect(r.ok).toBe(true);
    if (!r.ok) {
      return;
    }
    expect(r.changed).toBe(true);
    const parsed = JSON.parse(r.content) as {
      mcpServers: Record<string, { command: string; args: string[] }>;
    };
    expect(parsed.mcpServers['jmix-navigator'].command).toBe('node');
    expect(parsed.mcpServers['other-server']).toBeUndefined();
    expect(parsed.mcpServers['jmix-navigator'].args[2]).toBe('${workspaceFolder}');
  });

  it('preserves other servers and top-level keys', () => {
    const existing = JSON.stringify({
      inputs: [{ id: 'x' }],
      mcpServers: {
        'other-server': { type: 'stdio', command: 'python', args: ['-m', 'pkg'] },
      },
    });
    const r = mergeJmixNavigatorIntoMcpJson(existing, entry);
    expect(r.ok).toBe(true);
    if (!r.ok) {
      return;
    }
    const parsed = JSON.parse(r.content) as {
      inputs: unknown[];
      mcpServers: Record<string, unknown>;
    };
    expect(parsed.inputs).toHaveLength(1);
    expect(parsed.mcpServers['other-server']).toEqual({
      type: 'stdio',
      command: 'python',
      args: ['-m', 'pkg'],
    });
    expect(parsed.mcpServers['jmix-navigator']).toBeDefined();
  });

  it('is idempotent when entry unchanged', () => {
    const first = mergeJmixNavigatorIntoMcpJson(undefined, entry);
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const second = mergeJmixNavigatorIntoMcpJson(first.content, entry);
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    expect(second.changed).toBe(false);
  });

  it('updates jmix-navigator when cli path changes', () => {
    const existing = mergeJmixNavigatorIntoMcpJson(undefined, entry);
    expect(existing.ok).toBe(true);
    if (!existing.ok) {
      return;
    }
    const next = mergeJmixNavigatorIntoMcpJson(existing.content, {
      command: 'node',
      args: jmixMcpJsonArgsForWorkspace('/ext/v2/dist/mcp-server/cli.js'),
    });
    expect(next.ok).toBe(true);
    if (!next.ok) {
      return;
    }
    expect(next.changed).toBe(true);
  });

  it('returns error for malformed file without clobbering parse contract', () => {
    const r = mergeJmixNavigatorIntoMcpJson('{', entry);
    expect(r.ok).toBe(false);
  });

  it.each(['[1]', '"str"', '5', 'null'])(
    'rejects non-object mcpServers (%s) without rewriting it',
    (servers) => {
      const r = mergeJmixNavigatorIntoMcpJson(`{"mcpServers": ${servers}}`, entry);
      expect(r.ok).toBe(false);
    },
  );
});
