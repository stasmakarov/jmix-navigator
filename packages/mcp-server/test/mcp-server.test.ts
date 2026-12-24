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
  attributeNodeId,
  buildCheckData,
  entityNodeId,
  enumNodeId,
  formatEntityContextMarkdown,
  formatViewContextMarkdown,
  parseDiagnosticRuleFilter,
  SCHEMA_VERSION,
  scanProject,
  viewNodeId,
} from '@jmix-navigator/core';

import { MCP_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';
import { containsWorkspaceRoot } from '../src/privacy.js';
import { encodeListCursor } from '../src/pagination.js';
import { createJmixNavigatorMcpServer } from '../src/server.js';
import { WorkspaceSnapshotCache } from '../src/snapshot-cache.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_BIN = path.join(PKG_ROOT, 'dist/cli.js');
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const E2E_ROOT = path.join(CORE_FIXTURES, 'jmix-composite-e2e');
const MINI_ROOT = path.join(CORE_FIXTURES, 'jmix-entities-mini');
const PROPS_MINI_ROOT = path.join(CORE_FIXTURES, 'jmix-project-props-mini');
const ENUM_ID_FIELD_ROOT = path.join(CORE_FIXTURES, 'jmix-enum-id-field-mini');
const SPRING_CONFIG_MINI = path.join(CORE_FIXTURES, 'spring-config-mini');
const SPRING_CONFIG_MULTI = path.join(CORE_FIXTURES, 'spring-config-multi');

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
      'check_consistency',
      'find_entity',
      'get_architecture_diagnostics',
      'get_effective_config',
      'get_entity_context',
      'get_entity_er_diagram',
      'get_entity_slice',
      'get_focus_graph',
      'get_grouped_entity_graph',
      'get_module_map',
      'get_schema_chronology',
      'get_semantic_diff',
      'get_service_context',
      'get_table_lens_metrics',
      'get_task',
      'get_ui_navigation_map',
      'get_view_context',
      'list_missing_translations',
      'list_skills',
      'list_task_tails',
      'list_tasks',
      'list_unresolved',
      'load_skill',
      'neighbors',
      'paths_between',
      'roles_for_entity',
      'roles_for_view',
      'search_business_terms',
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
    expect(tools.tools.length).toBe(29);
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

  it('check_consistency matches CLI check counts on e2e fixture', async () => {
    const scan = await scanProject(E2E_ROOT);
    const cli = buildCheckData(scan, {
      workspaceRoot: E2E_ROOT,
      ruleFilter: parseDiagnosticRuleFilter([]),
    });
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'check_consistency',
      arguments: { limit: 500 },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      summary: { violations: number; unknown: number };
      total: number;
    };
    expect(data.summary.violations).toBe(cli.diagnostics.violations.length);
    expect(data.summary.unknown).toBe(cli.diagnostics.unknown.length);
    expect(data.total).toBe(
      cli.diagnostics.violations.length + cli.diagnostics.unknown.length,
    );
    await client.close();
  });

  it('check_consistency rejects unknown rule ids', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'check_consistency',
      arguments: { rules: ['not-a-real-rule'] },
    });
    expect(result.isError).toBe(true);
    expect(result.content?.[0]?.type).toBe('text');
    const text = (result.content?.[0] as { text?: string })?.text ?? '';
    expect(text).toContain('missing-message-key');
    await client.close();
  });

  it('check_consistency paginates and reports stale cursor on modelRevision mismatch', async () => {
    const cache = new WorkspaceSnapshotCache(E2E_ROOT);
    const client = await connectInMemory(E2E_ROOT, { snapshot: cache });
    const page1 = await client.callTool({
      name: 'check_consistency',
      arguments: { limit: 1 },
    });
    const d1 = envelopeFromTool(page1).data as {
      nextCursor: string | null;
      total: number;
      findings: unknown[];
    };
    expect(d1.total).toBeGreaterThan(1);
    expect(d1.nextCursor).toBeTruthy();
    expect(d1.findings).toHaveLength(1);

    const page2 = await client.callTool({
      name: 'check_consistency',
      arguments: { limit: 1, cursor: d1.nextCursor! },
    });
    const d2 = envelopeFromTool(page2).data as { nextCursor: string | null; findings: unknown[] };
    expect(d2.findings).toHaveLength(1);

    let cursor: string | null = d2.nextCursor;
    while (cursor) {
      const r = await client.callTool({
        name: 'check_consistency',
        arguments: { limit: 1, cursor },
      });
      const d = envelopeFromTool(r).data as { nextCursor: string | null };
      cursor = d.nextCursor;
    }

    const stale = await client.callTool({
      name: 'check_consistency',
      arguments: {
        limit: 1,
        cursor: encodeListCursor('stale-revision', 0, {
          tool: 'check_consistency',
          filters: {
            rules: null,
            module: null,
            file: null,
            includeScanIssues: false,
          },
        }),
      },
    });
    expect(stale.isError).toBe(true);

    const wrongTool = await client.callTool({
      name: 'list_unresolved',
      arguments: { limit: 1, cursor: d1.nextCursor! },
    });
    expect(wrongTool.isError).toBe(true);
    await client.close();
  });

  it('check_consistency counts .cursorignore excluded findings', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-check-ignore-'));
    try {
      fs.cpSync(E2E_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      const beforeIgnore = buildCheckData(await scanProject(workspace), {
        workspaceRoot: workspace,
        ruleFilter: parseDiagnosticRuleFilter([]),
      });

      fs.writeFileSync(path.join(workspace, '.cursorignore'), '**/*.xml\n');

      const client = await connectInMemory(workspace);
      const result = await client.callTool({
        name: 'check_consistency',
        arguments: { limit: 500 },
      });
      const data = envelopeFromTool(result).data as {
        summary: { violations: number; excluded: number };
      };
      expect(data.summary.excluded).toBeGreaterThan(0);
      expect(data.summary.violations).toBeLessThan(
        beforeIgnore.diagnostics.violations.length,
      );
      await client.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('list_missing_translations reports missing vs empty on props mini', async () => {
    const client = await connectInMemory(PROPS_MINI_ROOT);
    const result = await client.callTool({
      name: 'list_missing_translations',
      arguments: { locales: ['en', 'ru'] },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      items: Array<{ key: string; locale: string; status: string }>;
    };
    const emptyRu = data.items.find((r) => r.key === 'app.title' && r.locale === 'ru');
    expect(emptyRu?.status).toBe('empty');
    expect(containsWorkspaceRoot(JSON.stringify(result), PROPS_MINI_ROOT)).toBe(false);
    await client.close();
  });

  it('neighbors on enum id-field pattern returns attribute uses edges (MCP)', async () => {
    const client = await connectInMemory(ENUM_ID_FIELD_ROOT);
    const enumId = enumNodeId('com.fixture.enumid.TaskState');
    const result = await client.callTool({
      name: 'neighbors',
      arguments: { target: enumId, depth: 1, direction: 'in' },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      edges: Array<{ kind: string; from: string; to: string }>;
    };
    const attrId = attributeNodeId('com.fixture.enumid.TaskItem', 'state');
    expect(data.edges.some((e) => e.kind === 'uses' && e.from === attrId && e.to === enumId)).toBe(
      true,
    );
    await client.close();
  });

  it('paths_between errors when from node is excluded by .cursorignore', async () => {
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-paths-ignore-'));
    try {
      fs.cpSync(E2E_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      fs.writeFileSync(
        path.join(workspace, '.cursorignore'),
        '**/com/e2e/common/entity/Ticket.java\n',
      );
      const client = await connectInMemory(workspace);
      const reader = (await scanProject(workspace)).roles.find((r) => r.code === 'ticket-reader');
      expect(reader).toBeDefined();
      const result = await client.callTool({
        name: 'paths_between',
        arguments: { from: ticketId, to: reader!.id, maxDepth: 3 },
      });
      expect(result.isError).toBe(true);
      const text = (result.content?.[0] as { text?: string })?.text ?? '';
      expect(text).toContain('Unknown graph node');
      await client.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('graph tool summaries match filtered payload counts', async () => {
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-graph-summary-'));
    try {
      fs.cpSync(E2E_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      fs.writeFileSync(path.join(workspace, '.cursorignore'), '**/TicketReaderRole.java\n');

      const client = await connectInMemory(workspace);
      const neighbors = await client.callTool({
        name: 'neighbors',
        arguments: { target: ticketId, depth: 2 },
      });
      const nData = envelopeFromTool(neighbors).data as {
        nodes: unknown[];
        edges: unknown[];
      };
      const nText = (neighbors.content?.[0] as { text?: string })?.text ?? '';
      expect(nText).toContain(`${nData.nodes.length} node(s)`);
      expect(nText).toContain(`${nData.edges.length} edge(s)`);

      await client.close();

      const clientPlain = await connectInMemory(E2E_ROOT);
      const readerRole = (await scanProject(E2E_ROOT)).roles.find((r) => r.code === 'ticket-reader');
      const paths = await clientPlain.callTool({
        name: 'paths_between',
        arguments: { from: ticketId, to: readerRole!.id, maxDepth: 3 },
      });
      const pData = envelopeFromTool(paths).data as { paths: unknown[] };
      const pText = (paths.content?.[0] as { text?: string })?.text ?? '';
      expect(pText).toContain(`${pData.paths.length} shortest path(s)`);
      await clientPlain.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('honors .cursorignore in neighbors and find_entity', async () => {
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-graph-ignore-'));
    try {
      fs.cpSync(E2E_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      fs.writeFileSync(
        path.join(workspace, '.cursorignore'),
        '**/com/e2e/common/entity/Ticket.java\n',
      );

      const client = await connectInMemory(workspace);
      const neighbors = await client.callTool({
        name: 'neighbors',
        arguments: { target: ticketId, depth: 1 },
      });
      expect(neighbors.isError).toBe(true);
      const neighText = (neighbors.content?.[0] as { text?: string })?.text ?? '';
      expect(neighText).toContain('Unknown graph node');

      const find = await client.callTool({
        name: 'find_entity',
        arguments: { query: 'com.e2e.common.entity.Ticket', limit: 20, exact: true },
      });
      expect(find.isError).toBeFalsy();
      const data = envelopeFromTool(find).data as { candidates: unknown[] };
      expect(data.candidates).toHaveLength(0);
      await client.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('neighbors returns provenance-bearing nodes and edges', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = await client.callTool({
      name: 'neighbors',
      arguments: { target: ticketId, depth: 1 },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      nodes: Array<{ provenance: { extractor: string } }>;
      edges: Array<{ provenance: { extractor: string } }>;
    };
    expect(data.nodes.length).toBeGreaterThan(1);
    expect(data.nodes.every((n) => n.provenance.extractor)).toBe(true);
    expect(data.edges.length).toBeGreaterThan(0);
    expect(containsWorkspaceRoot(JSON.stringify(result), E2E_ROOT)).toBe(false);
    await client.close();
  });

  it('paths_between from node to itself returns one empty-edge path when exportable', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = await client.callTool({
      name: 'paths_between',
      arguments: { from: ticketId, to: ticketId, maxDepth: 1 },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as { paths: Array<{ edges: unknown[] }> };
    expect(data.paths).toEqual([{ edges: [] }]);
    const text = (result.content?.[0] as { text?: string })?.text ?? '';
    expect(text).toContain('1 shortest path(s)');
    await client.close();
  });

  it('paths_between from node to itself errors when node is in .cursorignore', async () => {
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-mcp-same-path-'));
    try {
      fs.cpSync(E2E_ROOT, path.join(tmp, 'proj'), { recursive: true });
      const workspace = path.join(tmp, 'proj');
      fs.writeFileSync(
        path.join(workspace, '.cursorignore'),
        '**/com/e2e/common/entity/Ticket.java\n',
      );
      const client = await connectInMemory(workspace);
      const result = await client.callTool({
        name: 'paths_between',
        arguments: { from: ticketId, to: ticketId, maxDepth: 1 },
      });
      expect(result.isError).toBe(true);
      const text = (result.content?.[0] as { text?: string })?.text ?? '';
      expect(text).toContain('Unknown graph node');
      await client.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('paths_between returns shortest grant path between Ticket and ticket-reader', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const scan = await scanProject(E2E_ROOT);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const reader = scan.roles.find((r) => r.code === 'ticket-reader');
    expect(reader).toBeDefined();
    const result = await client.callTool({
      name: 'paths_between',
      arguments: { from: ticketId, to: reader!.id, maxDepth: 2 },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      paths: Array<{ edges: Array<{ kind: string }> }>;
    };
    expect(data.paths.length).toBeGreaterThanOrEqual(1);
    expect(data.paths[0]?.edges[0]?.kind).toBe('grants');
    await client.close();
  });

  it('paths_between errors on unknown target', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'paths_between',
      arguments: {
        from: entityNodeId('com.e2e.common.entity.Ticket'),
        to: 'missing-node',
      },
    });
    expect(result.isError).toBe(true);
    await client.close();
  });

  it('list_unresolved returns rows without absolute paths', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'list_unresolved',
      arguments: { limit: 5 },
    });
    expect(result.isError).toBeFalsy();
    expect(containsWorkspaceRoot(JSON.stringify(result), E2E_ROOT)).toBe(false);
    const data = envelopeFromTool(result).data as { total: number };
    expect(data.total).toBeGreaterThan(0);
    await client.close();
  });

  it('get_effective_config returns staticPreview envelope without absolute paths', async () => {
    const client = await connectInMemory(SPRING_CONFIG_MINI);
    const result = await client.callTool({
      name: 'get_effective_config',
      arguments: { profiles: ['dev'], keyPrefix: 'app.' },
    });
    expect(result.isError).toBeFalsy();
    const env = envelopeFromTool(result);
    expect(env.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);
    const data = env.data as { mode: string; properties: { key: string }[] };
    expect(data.mode).toBe('staticPreview');
    expect(data.properties.some((p) => p.key === 'app.greeting')).toBe(true);
    expect(containsWorkspaceRoot(JSON.stringify(result), SPRING_CONFIG_MINI)).toBe(false);
    await client.close();
  });

  it('get_effective_config expands profile groups', async () => {
    const client = await connectInMemory(SPRING_CONFIG_MINI);
    const result = await client.callTool({
      name: 'get_effective_config',
      arguments: { profiles: ['dev-with-local'] },
    });
    const data = envelopeFromTool(result).data as { expandedProfiles: string[] };
    expect(data.expandedProfiles).toEqual(
      expect.arrayContaining(['dev-with-local', 'dev', 'local']),
    );
    await client.close();
  });

  it('get_effective_config masks prod secrets by default', async () => {
    const client = await connectInMemory(SPRING_CONFIG_MINI);
    const masked = await client.callTool({
      name: 'get_effective_config',
      arguments: { profile: 'prod', keyPrefix: 'app.prod.' },
    });
    const props = (envelopeFromTool(masked).data as { properties: { display: { state: string } }[] })
      .properties;
    expect(props.every((p) => p.display.state === 'masked')).toBe(true);

    const clear = await client.callTool({
      name: 'get_effective_config',
      arguments: { profile: 'prod', keyPrefix: 'app.prod.', maskSecrets: false },
    });
    const clearProps = (
      envelopeFromTool(clear).data as { properties: { display: { text?: string } }[] }
    ).properties;
    expect(clearProps.some((p) => p.display.text?.includes('prod-secret'))).toBe(true);
    await client.close();
  });

  it('get_effective_config errors on multi-module profile without module', async () => {
    const client = await connectInMemory(SPRING_CONFIG_MULTI);
    const result = await client.callTool({
      name: 'get_effective_config',
      arguments: { profile: 'dev' },
    });
    expect(result.isError).toBe(true);
    await client.close();
  });

  it('CLI --help exits 0 and prints to stderr only', () => {
    const result = spawnSync('node', [CLI_BIN, '--help'], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('--workspace');
    expect(result.stdout).toBe('');
  });
});