import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { entityNodeId, SCHEMA_VERSION } from '@jmix-navigator/core';

import { MCP_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';
import { containsWorkspaceRoot } from '../src/privacy.js';
import { createJmixNavigatorMcpServer } from '../src/server.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_FIXTURES = path.join(PKG_ROOT, '../core/test/fixtures');
const E2E_ROOT = path.join(CORE_FIXTURES, 'jmix-composite-e2e');
const NAV_ROOT = path.join(CORE_FIXTURES, 'jmix-ui-navigation');
const MINI_ROOT = path.join(CORE_FIXTURES, 'jmix-entities-mini');

const PHASE4_TOOLS = [
  'get_entity_er_diagram',
  'get_entity_slice',
  'get_focus_graph',
  'get_grouped_entity_graph',
  'get_schema_chronology',
  'get_semantic_diff',
  'get_table_lens_metrics',
  'get_ui_navigation_map',
  'search_business_terms',
] as const;

async function connectInMemory(workspaceRoot: string): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createJmixNavigatorMcpServer(workspaceRoot);
  const client = new Client({ name: 'phase4-test-client', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

function envelopeFromTool(result: { structuredContent?: unknown }) {
  expect(result.structuredContent).toBeDefined();
  return result.structuredContent as Record<string, unknown>;
}

function initGitRepo(dir: string): void {
  const run = (args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  run(['init']);
  run(['branch', '-M', 'main']);
  run(['config', 'user.email', 't@example.com']);
  run(['config', 'user.name', 'Test']);
}

describe('Phase 4 projection MCP tools', () => {
  it('registers all projection tools with read-only annotations', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const listed = await client.listTools();
    const byName = new Map(listed.tools.map((t) => [t.name, t]));
    for (const name of PHASE4_TOOLS) {
      const tool = byName.get(name);
      expect(tool, `missing tool ${name}`).toBeDefined();
      expect(tool!.annotations?.readOnlyHint).toBe(true);
      expect(tool!.annotations?.openWorldHint).toBe(false);
    }
    await client.close();
  });

  it('get_ui_navigation_map returns edges and optional mermaid', async () => {
    const client = await connectInMemory(NAV_ROOT);
    const jsonResult = await client.callTool({
      name: 'get_ui_navigation_map',
      arguments: {},
    });
    expect(jsonResult.isError).toBeFalsy();
    const env = envelopeFromTool(jsonResult);
    expect(env.coreSchemaVersion).toBe(SCHEMA_VERSION);
    expect(env.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);

    const map = env.data as { edges: unknown[]; mermaid?: string };
    expect(map.edges.length).toBeGreaterThan(0);
    expect(map.mermaid).toBeUndefined();

    const filtered = await client.callTool({
      name: 'get_ui_navigation_map',
      arguments: { viewId: 'Order.list' },
    });
    const filteredData = envelopeFromTool(filtered).data as {
      edges: { fromViewId: string; toViewId?: string }[];
    };
    const relatedIds = new Set<string>();
    for (const e of filteredData.edges) {
      relatedIds.add(e.fromViewId);
      if (e.toViewId) {
        relatedIds.add(e.toViewId);
      }
    }
    expect(relatedIds.has('Order.list')).toBe(true);
    expect(filteredData.edges.length).toBeLessThanOrEqual(map.edges.length);

    const mermaidResult = await client.callTool({
      name: 'get_ui_navigation_map',
      arguments: { format: 'mermaid' },
    });
    const mermaidData = envelopeFromTool(mermaidResult).data as { mermaid: string };
    expect(mermaidData.mermaid).toMatch(/flowchart|graph/i);

    const unknownView = await client.callTool({
      name: 'get_ui_navigation_map',
      arguments: { viewId: 'NoSuchView_xyz_999' },
    });
    expect(unknownView.isError).toBe(true);
    expect(String(unknownView.content?.[0]?.text ?? '')).toMatch(/Unknown view/);
    expect(containsWorkspaceRoot(JSON.stringify(unknownView), NAV_ROOT)).toBe(false);

    expect(containsWorkspaceRoot(JSON.stringify(jsonResult), NAV_ROOT)).toBe(false);
    await client.close();
  });

  it('get_entity_slice returns grouped slice and errors on unknown entity', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const ticketFqn = 'com.e2e.common.entity.Ticket';
    const ok = await client.callTool({
      name: 'get_entity_slice',
      arguments: { target: ticketFqn, format: 'mermaid' },
    });
    expect(ok.isError).toBeFalsy();
    const sliceData = envelopeFromTool(ok).data as {
      slice: { groups: { role: string }[]; entityLabel: string };
      mermaid: string;
    };
    expect(sliceData.slice.groups.some((g) => g.role === 'views')).toBe(true);
    expect(sliceData.mermaid).toMatch(/^flowchart TB/);

    const missing = await client.callTool({
      name: 'get_entity_slice',
      arguments: { target: 'NoSuchEntity_zz' },
    });
    expect(missing.isError).toBe(true);
    expect(envelopeFromTool(missing).data).toMatchObject({ target: 'NoSuchEntity_zz' });
    await client.close();
  });

  it('get_entity_er_diagram resolves entity and emits erDiagram', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'get_entity_er_diagram',
      arguments: { entityName: 'e2e_Ticket', depth: 2 },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as { mermaid: string; entityIds: string[] };
    expect(data.mermaid).toMatch(/^erDiagram/);
    expect(data.entityIds.length).toBeGreaterThanOrEqual(1);

    const bad = await client.callTool({
      name: 'get_entity_er_diagram',
      arguments: { entityName: 'missing_entity_xyz' },
    });
    expect(bad.isError).toBe(true);
    await client.close();
  });

  it('get_grouped_entity_graph honors interModuleOnly', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const full = await client.callTool({
      name: 'get_grouped_entity_graph',
      arguments: { maxDepth: 1 },
    });
    const cross = await client.callTool({
      name: 'get_grouped_entity_graph',
      arguments: { interModuleOnly: true, maxDepth: 1 },
    });
    const fullData = envelopeFromTool(full).data as { stats: { edgeCount: number } };
    const crossData = envelopeFromTool(cross).data as {
      edges: { crossModule: boolean }[];
      stats: { edgeCount: number };
    };
    expect(crossData.stats.edgeCount).toBeLessThanOrEqual(fullData.stats.edgeCount);
    expect(crossData.edges.every((e) => e.crossModule)).toBe(true);
    await client.close();
  });

  it('get_focus_graph returns neighbourhood and errors on unknown center', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const ok = await client.callTool({
      name: 'get_focus_graph',
      arguments: { centerId: ticketId, hops: 1 },
    });
    expect(ok.isError).toBeFalsy();
    const graph = envelopeFromTool(ok).data as {
      graph: { nodes: unknown[]; stats: { depth: number } };
    };
    expect(graph.graph.nodes.length).toBeGreaterThan(0);
    expect(graph.graph.stats.depth).toBe(1);

    const bad = await client.callTool({
      name: 'get_focus_graph',
      arguments: { centerId: 'node:does-not-exist-xyz' },
    });
    expect(bad.isError).toBe(true);
    await client.close();
  });

  it('get_table_lens_metrics returns rows and validates sortBy', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const ok = await client.callTool({
      name: 'get_table_lens_metrics',
      arguments: { kind: 'entity', sortBy: 'loc', limit: 5 },
    });
    expect(ok.isError).toBeFalsy();
    const env = envelopeFromTool(ok);
    const data = env.data as { entities: unknown[]; views: unknown[] };
    expect(data.entities.length).toBeLessThanOrEqual(5);
    expect(data.views.length).toBe(0);

    const bad = await client.callTool({
      name: 'get_table_lens_metrics',
      arguments: { sortBy: 'not-a-column' },
    });
    expect(bad.isError).toBe(true);
    await client.close();
  });

  it('search_business_terms finds entity hits', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const ok = await client.callTool({
      name: 'search_business_terms',
      arguments: { query: 'Ticket', limit: 10 },
    });
    expect(ok.isError).toBeFalsy();
    const data = envelopeFromTool(ok).data as { hits: { kind: string; label: string }[] };
    expect(data.hits.length).toBeGreaterThan(0);
    expect(data.hits.some((h) => h.label.includes('Ticket') || h.kind === 'entity')).toBe(true);

    const emptyQuery = await client.callTool({
      name: 'search_business_terms',
      arguments: { query: '   ' },
    });
    expect(emptyQuery.isError).toBe(true);
    await client.close();
  });

  it('get_schema_chronology returns tables on e2e fixture with default cap', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({
      name: 'get_schema_chronology',
      arguments: {},
    });
    expect(result.isError).toBeFalsy();
    const env = envelopeFromTool(result);
    const data = env.data as {
      tables: unknown[];
      orderedChangesets: unknown[];
    };
    expect(data.tables.length).toBeGreaterThan(0);
    expect(data.orderedChangesets.length).toBeLessThanOrEqual(100);

    const fullData = env.data as {
      tables: { tableName: string; changesets: unknown[] }[];
      orderedChangesets: unknown[];
    };
    const sampleTable = fullData.tables[0]!.tableName;
    const filteredResult = await client.callTool({
      name: 'get_schema_chronology',
      arguments: { table: sampleTable, limit: 50 },
    });
    const filteredData = envelopeFromTool(filteredResult).data as {
      tables: { tableName: string; changesets: unknown[] }[];
      orderedChangesets: unknown[];
    };
    expect(filteredData.tables.length).toBeGreaterThan(0);
    expect(filteredData.orderedChangesets.length).toBeGreaterThan(0);
    expect(filteredData.orderedChangesets.length).toBeLessThanOrEqual(50);
    expect(filteredData.orderedChangesets.length).toBeLessThanOrEqual(
      fullData.orderedChangesets.length,
    );
    await client.close();
  });

  it('get_semantic_diff rejects invalid refs and diffs between commits', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const invalid = await client.callTool({
      name: 'get_semantic_diff',
      arguments: { baseRef: '--evil' },
    });
    expect(invalid.isError).toBe(true);
    expect(String(invalid.content?.[0]?.text ?? '')).toMatch(/Semantic diff failed/i);

    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-mcp-semantic-'));
    try {
      cpSync(MINI_ROOT, tmp, { recursive: true });
      initGitRepo(tmp);
      const run = (args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });
      run(['add', '.']);
      run(['commit', '-m', 'base']);
      writeFileSync(
        path.join(tmp, 'core/src/main/java/com/fixture/entity/Scratch.java'),
        `package com.fixture.entity;
import io.jmix.core.entity.annotation.JmixEntity;
import jakarta.persistence.Entity;
import java.util.UUID;
@JmixEntity
@Entity
public class Scratch {
    @jakarta.persistence.Id
    private UUID id;
}
`,
        'utf8',
      );
      run(['add', '.']);
      run(['commit', '-m', 'add scratch']);

      const tmpClient = await connectInMemory(tmp);
      const diff = await tmpClient.callTool({
        name: 'get_semantic_diff',
        arguments: { baseRef: 'HEAD~1', format: 'json' },
      });
      expect(diff.isError).toBeFalsy();
      const data = envelopeFromTool(diff).data as {
        diff: { summary: { entities: { added: number } } };
      };
      expect(data.diff.summary.entities.added).toBeGreaterThanOrEqual(1);
      await tmpClient.close();
    } finally {
      // tmp cleaned by OS
    }

    await client.close();
  });
});