import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import {
  entityNodeId,
  formatEntityContextMarkdown,
  formatViewContextMarkdown,
  SCHEMA_VERSION,
  scanProject,
  viewNodeId,
} from '@jmix-navigator/core';

import { MCP_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';
import { containsWorkspaceRoot } from '../src/privacy.js';
import { createJmixNavigatorMcpServer } from '../src/server.js';
import { WorkspaceSnapshotCache } from '../src/snapshot-cache.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_BIN = path.join(PKG_ROOT, 'dist/cli.js');
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const E2E_ROOT = path.join(CORE_FIXTURES, 'jmix-composite-e2e');
const MINI_ROOT = path.join(CORE_FIXTURES, 'jmix-entities-mini');

async function connectInMemory(
  workspaceRoot: string,
  serverOptions?: Parameters<typeof createJmixNavigatorMcpServer>[1],
): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createJmixNavigatorMcpServer(workspaceRoot, serverOptions);
  const client = new Client({ name: 'test-client', version: '1.0.0' });

  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

function envelopeFromTool(result: { structuredContent?: unknown }) {
  expect(result.structuredContent).toBeDefined();
  return result.structuredContent as Record<string, unknown>;
}

describe('jmix-navigator MCP server', () => {
  it('lists tools with read-only annotations', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'find_entity',
      'get_entity_context',
      'get_view_context',
      'roles_for_entity',
      'roles_for_view',
      'views_for_entity',
    ]);

    for (const tool of listed.tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.openWorldHint).toBe(false);
    }
    await client.close();
  });

  it('find_entity returns envelope fields without absolute workspace paths', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'find_entity',
      arguments: { query: 'Ticket', limit: 5 },
    });

    expect(result.isError).toBeFalsy();
    const env = envelopeFromTool(result);
    expect(env.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);
    expect(env.coreSchemaVersion).toBe(SCHEMA_VERSION);
    expect(typeof env.modelRevision).toBe('string');
    expect(env.snapshotSource).toBe('disk');
    expect(env.stale).toBe(false);

    const json = JSON.stringify(result);
    expect(containsWorkspaceRoot(json, E2E_ROOT)).toBe(false);

    const data = env.data as { candidates: { fqn: string }[] };
    expect(data.candidates.some((c) => c.fqn.includes('Ticket'))).toBe(true);
    await client.close();
  });

  it('find_entity reports zero hits', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'find_entity',
      arguments: { query: 'NoSuchEntity_XYZ_999' },
    });
    const env = envelopeFromTool(result);
    const data = env.data as { matchCount: number };
    expect(data.matchCount).toBe(0);
    await client.close();
  });

  it('find_entity marks duplicate short names ambiguous', async () => {
    const client = await connectInMemory(MINI_ROOT);
    const result = await client.callTool({
      name: 'find_entity',
      arguments: { query: 'fixt_Dup' },
    });
    const data = envelopeFromTool(result).data as {
      candidates: { resolution: string }[];
    };
    expect(data.candidates.length).toBeGreaterThan(1);
    expect(data.candidates.every((c) => c.resolution === 'ambiguous')).toBe(true);
    await client.close();
  });

  it('get_entity_context returns structured entity and markdown', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ticket = scan.entities.find((e) => e.entityName === 'e2e_Ticket')!;
    const ticketId = entityNodeId(ticket.fqn);

    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'get_entity_context',
      arguments: { target: ticketId },
    });

    expect(result.isError).toBeFalsy();
    const env = envelopeFromTool(result);
    const data = env.data as { entity: unknown; markdown: string };
    expect(data.entity).toBeTruthy();
    expect(data.markdown).toContain('e2e_Ticket');
    expect(containsWorkspaceRoot(JSON.stringify(result), E2E_ROOT)).toBe(false);
    await client.close();
  });

  it('returns isError when the first scan fails', async () => {
    const cache = new WorkspaceSnapshotCache(E2E_ROOT, {
      scan: async () => {
        throw new Error('first scan failed');
      },
    });
    const client = await connectInMemory(E2E_ROOT, { snapshot: cache });
    const result = await client.callTool({
      name: 'find_entity',
      arguments: { query: 'Ticket' },
    });
    expect(result.isError).toBe(true);
    expect(result.content?.[0]?.type).toBe('text');
    await client.close();
  });

  it('get_entity_context isError when not found', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'get_entity_context',
      arguments: { target: 'NoSuchEntity_XYZ' },
    });
    expect(result.isError).toBe(true);
    await client.close();
  });

  it('get_entity_context isError when ambiguous', async () => {
    const client = await connectInMemory(MINI_ROOT);
    const result = await client.callTool({
      name: 'get_entity_context',
      arguments: { target: 'fixt_Dup' },
    });
    expect(result.isError).toBe(true);
    const data = envelopeFromTool(result).data as { candidates: unknown[] };
    expect(data.candidates.length).toBeGreaterThan(1);
    await client.close();
  });

  it('honors .cursorignore in get_entity_context', async () => {
    const scan = await scanProject(MINI_ROOT);
    const order = scan.entities.find((e) => e.fqn === 'com.fixture.entity.Order')!;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-'));
    try {
      fs.cpSync(MINI_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      fs.writeFileSync(path.join(workspace, '.cursorignore'), '**/*.java\n');

      const client = await connectInMemory(workspace);
      const result = await client.callTool({
        name: 'get_entity_context',
        arguments: { target: order.id },
      });
      const data = envelopeFromTool(result).data as { markdown: string };
      expect(data.markdown).toContain('.cursorignore');
      await client.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('uses core entity context markdown export (masking + hygiene)', async () => {
    const scan = await scanProject(MINI_ROOT);
    const order = scan.entities.find((e) => e.fqn === 'com.fixture.entity.Order')!;
    const expected = formatEntityContextMarkdown(scan, order.id, { workspaceRoot: MINI_ROOT });

    const client = await connectInMemory(MINI_ROOT);
    const result = await client.callTool({
      name: 'get_entity_context',
      arguments: { target: order.id },
    });
    const data = envelopeFromTool(result).data as { markdown: string };
    expect(data.markdown).toBe(expected);
    await client.close();
  });

  it('stdio process serves initialize and tools/list with JSON only on stdout', async () => {
    const transport = new StdioClientTransport({
      command: 'node',
      args: [CLI_BIN, '--workspace', E2E_ROOT],
      stderr: 'pipe',
    });
    const client = new Client({ name: 'spawn-test', version: '1.0.0' });
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools.length).toBe(6);
    await client.close();
  });

  it('views_for_entity returns linked views without absolute paths', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'views_for_entity',
      arguments: { target: 'e2e_Ticket', limit: 10 },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      views: { viewId: string; relationKind: string }[];
    };
    expect(data.views.some((v) => v.viewId === 'Ticket.list')).toBe(true);
    expect(containsWorkspaceRoot(JSON.stringify(result), E2E_ROOT)).toBe(false);
    await client.close();
  });

  it('views_for_entity truncates with envelope flag', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'views_for_entity',
      arguments: { target: 'e2e_Ticket', limit: 1 },
    });
    const env = envelopeFromTool(result);
    expect(env.truncated).toBe(true);
    await client.close();
  });

  it('views_for_entity isError when not found or ambiguous', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const notFound = await client.callTool({
      name: 'views_for_entity',
      arguments: { target: 'NoSuchEntity_XYZ' },
    });
    expect(notFound.isError).toBe(true);
    await client.close();

    const clientMini = await connectInMemory(MINI_ROOT);
    const ambiguous = await clientMini.callTool({
      name: 'views_for_entity',
      arguments: { target: 'fixt_Dup' },
    });
    expect(ambiguous.isError).toBe(true);
    await clientMini.close();
  });

  it('get_view_context returns markdown aligned with core export', async () => {
    const scan = await scanProject(E2E_ROOT);
    const expected = formatViewContextMarkdown(scan, viewNodeId('Ticket.list'), {
      workspaceRoot: E2E_ROOT,
    });
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'get_view_context',
      arguments: { target: 'Ticket.list' },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as { markdown: string };
    expect(data.markdown).toBe(expected);
    await client.close();
  });

  it('get_view_context isError for ambiguous view id in jmix-views-mini', async () => {
    const viewsRoot = path.join(CORE_FIXTURES, 'jmix-views-mini');
    const client = await connectInMemory(viewsRoot);
    const result = await client.callTool({
      name: 'get_view_context',
      arguments: { target: 'Dup.shared' },
    });
    expect(result.isError).toBe(true);
    await client.close();
  });

  it('roles_for_entity reports explicit and wildcard grants', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'roles_for_entity',
      arguments: { target: 'e2e_Ticket' },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      roles: Array<{ code: string; grantKind: string }>;
    };
    expect(data.roles.find((r) => r.code === 'ticket-reader')?.grantKind).toBe('explicit');
    expect(data.roles.find((r) => r.code === 'wildcard-pack')?.grantKind).toBe('wildcard');
    await client.close();
  });

  it('roles_for_view lists ticket-reader and menu item', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'roles_for_view',
      arguments: { target: 'Ticket.list' },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      roles: Array<{ code: string; policies: Array<{ grantKind: string }> }>;
      menuItems: unknown[];
    };
    const reader = data.roles.find((r) => r.code === 'ticket-reader');
    expect(reader?.policies.some((p) => p.grantKind === 'explicit')).toBe(true);
    expect(data.menuItems.length).toBeGreaterThan(0);
    await client.close();
  });

  it('honors .cursorignore for descriptors in views_for_entity', async () => {
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-views-'));
    try {
      fs.cpSync(E2E_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      fs.writeFileSync(
        path.join(workspace, '.cursorignore'),
        '**/ticket-list-view.xml\n',
      );

      const client = await connectInMemory(workspace);
      const result = await client.callTool({
        name: 'views_for_entity',
        arguments: { target: ticketId },
      });
      const data = envelopeFromTool(result).data as {
        views: Array<{ viewId: string; descriptorFile?: string }>;
      };
      const list = data.views.find((v) => v.viewId === 'Ticket.list');
      expect(list?.descriptorFile).toBe('[excluded]');
      await client.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('honors .cursorignore for role sources in roles_for_entity', async () => {
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-roles-'));
    try {
      fs.cpSync(E2E_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      fs.writeFileSync(path.join(workspace, '.cursorignore'), '**/TicketReaderRole.java\n');

      const client = await connectInMemory(workspace);
      const result = await client.callTool({
        name: 'roles_for_entity',
        arguments: { target: ticketId },
      });
      const data = envelopeFromTool(result).data as {
        roles: Array<{ code: string }>;
      };
      expect(data.roles.some((r) => r.code === 'ticket-reader')).toBe(false);
      await client.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('CLI --help exits 0 and prints to stderr only', () => {
    const result = spawnSync('node', [CLI_BIN, '--help'], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('--workspace');
    expect(result.stdout).toBe('');
  });
});