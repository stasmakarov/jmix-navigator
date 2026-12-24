import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildEntitySliceByModule,
  buildFocusGraph,
  buildGroupedEntityGraph,
  entityNodeId,
  renderEntityErMermaid,
  renderEntitySliceMermaid,
  scanProject,
} from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const E2E = path.join(FIXTURES, 'jmix-composite-e2e');
const MM3A = path.join(FIXTURES, 'jmix-multimodule-3a');

describe('visualizations — entity slice and grouped graph', () => {
  it('buildEntitySliceByModule groups neighbors on jmix-composite-e2e Ticket', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = buildEntitySliceByModule(scan, ticketId);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') {
      return;
    }
    const { slice } = result;
    expect(slice.entityId).toBe(ticketId);
    const roles = new Set(slice.groups.map((g) => g.role));
    expect(roles.has('views')).toBe(true);
    expect(roles.has('roles')).toBe(true);
    expect(slice.groups.every((g) => g.items.length > 0)).toBe(true);
    const mermaid = renderEntitySliceMermaid(slice);
    expect(mermaid).toMatch(/^flowchart TB/);
    expect(mermaid).toContain('Ticket');
  });

  it('buildEntitySliceByModule on mm3a BaseParty includes replace and table groups', async () => {
    const scan = await scanProject(MM3A);
    const result = buildEntitySliceByModule(scan, 'BaseParty');
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') {
      return;
    }
    const replaceItems = result.slice.groups
      .filter((g) => g.role === 'replace')
      .flatMap((g) => g.items.map((i) => i.id));
    expect(replaceItems).toContain(entityNodeId('com.mm3a.primary.entity.ExtParty'));
    const tableGroup = result.slice.groups.find((g) => g.role === 'table');
    expect(tableGroup).toBeDefined();
    expect(tableGroup!.items.length).toBeGreaterThan(0);
    const spiItems = result.slice.groups.filter((g) => g.role === 'spi').flatMap((g) => g.items);
    expect(spiItems.length).toBeGreaterThan(0);
  });

  it('buildGroupedEntityGraph interModuleOnly filters intra-module edges on e2e', async () => {
    const scan = await scanProject(E2E);
    const full = buildGroupedEntityGraph(scan, { maxDepth: 1 });
    const cross = buildGroupedEntityGraph(scan, { interModuleOnly: true, maxDepth: 1 });
    expect(full.edges.length).toBeGreaterThanOrEqual(cross.edges.length);
    expect(cross.edges.every((e) => e.crossModule)).toBe(true);
    expect(full.moduleGroups.length).toBeGreaterThan(0);
  });

  it('buildGroupedEntityGraph respects node and edge caps and AbortSignal', async () => {
    const scan = await scanProject(E2E);
    const capped = buildGroupedEntityGraph(scan, { maxNodes: 3, maxEdges: 2, maxDepth: 2 });
    expect(capped.stats.nodeCount).toBeLessThanOrEqual(3);
    expect(capped.stats.edgeCount).toBeLessThanOrEqual(2);
    expect(capped.truncated).toBe(true);

    const ac = new AbortController();
    ac.abort();
    expect(() => buildGroupedEntityGraph(scan, { signal: ac.signal })).toThrow();
  });

  it('renderEntityErMermaid emits erDiagram with relations', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const mmd = renderEntityErMermaid(scan, { entityIds: [ticketId] });
    expect(mmd).toMatch(/^erDiagram/);
    expect(mmd).toContain('Ticket');
  });
});

describe('visualizations — focus graph', () => {
  it('buildFocusGraph around Ticket entity includes views and grants', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = buildFocusGraph(scan, ticketId, { depth: 1 });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') {
      return;
    }
    const { graph } = result;
    expect(graph.centerId).toBe(ticketId);
    expect(graph.nodes.some((n) => n.kind === 'view')).toBe(true);
    expect(graph.edges.length).toBeGreaterThan(0);
    expect(graph.edges.every((e) => e.directed === true)).toBe(true);
  });

  it('buildFocusGraph hides wildcard roles by default', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const hidden = buildFocusGraph(scan, ticketId, { depth: 2, excludeWildcardRoles: true });
    const shown = buildFocusGraph(scan, ticketId, { depth: 2, excludeWildcardRoles: false });
    if (hidden.status !== 'ok' || shown.status !== 'ok') {
      return;
    }
    const hiddenRoles = hidden.graph.nodes.filter((n) => n.kind === 'role').length;
    const shownRoles = shown.graph.nodes.filter((n) => n.kind === 'role').length;
    expect(shownRoles).toBeGreaterThanOrEqual(hiddenRoles);
  });

  it('buildFocusGraph respects maxNeighborsPerGroup and depth cap', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const wide = buildFocusGraph(scan, ticketId, { depth: 2, maxNodes: 80 });
    const hubbed = buildFocusGraph(scan, ticketId, {
      depth: 2,
      maxNeighborsPerGroup: 1,
      maxNodes: 80,
    });
    if (wide.status !== 'ok' || hubbed.status !== 'ok') {
      return;
    }
    expect(hubbed.graph.nodes.length).toBeLessThanOrEqual(wide.graph.nodes.length);
    const deep = buildFocusGraph(scan, ticketId, { depth: 3, maxNodes: 80 });
    expect(deep.status).toBe('ok');
    if (deep.status === 'ok') {
      expect(deep.graph.stats.depth).toBe(3);
    }
  });

  it('deterministic JSON across repeated focus graph builds', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const a = buildFocusGraph(scan, ticketId, { depth: 2, maxNodes: 40 });
    const b = buildFocusGraph(scan, ticketId, { depth: 2, maxNodes: 40 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});