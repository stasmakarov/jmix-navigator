import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildEntitySliceByModule,
  buildFocusGraph,
  buildGroupedEntityGraph,
  entityNodeId,
  mermaidErAttributeType,
  renderEntityErMermaid,
  renderEntitySliceMermaid,
  sanitizeMermaidId,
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
    expect(cross.stats.nodeCount).toBeLessThanOrEqual(full.stats.nodeCount);
    if (full.stats.nodeCount > cross.stats.nodeCount) {
      const crossIds = new Set(cross.moduleGroups.flatMap((g) => g.nodes.map((n) => n.id)));
      for (const e of cross.edges) {
        expect(crossIds.has(e.from)).toBe(true);
        expect(crossIds.has(e.to)).toBe(true);
      }
    }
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

  it('renderEntityErMermaid sanitizes generic Java types for Mermaid 11', async () => {
    expect(mermaidErAttributeType('java.util.List<BlueprintSlot>')).toBe('List_BlueprintSlot');
    expect(mermaidErAttributeType('List<TicketLine>')).toBe('List_TicketLine');
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const mmd = renderEntityErMermaid(scan, { entityIds: [ticketId] });
    const attrLines = mmd
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('erDiagram') && !l.startsWith('Ticket {') && l !== '}');
    for (const line of attrLines) {
      expect(line).not.toMatch(/[<>]/);
    }
    expect(mmd).toContain('List_TicketLine');
  });

  it('sanitizeMermaidId is collision-free for dots vs dashes', () => {
    const dot = sanitizeMermaidId('entity:a.b');
    const dash = sanitizeMermaidId('entity:a-b');
    expect(dot).not.toBe(dash);
    expect(dot).toContain('_x');
    expect(dash).toContain('_x');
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
    expect(graph.edges.some((e) => e.directed)).toBe(true);
    expect(graph.edges.some((e) => !e.directed)).toBe(true);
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

  it('buildFocusGraph returns empty graph when center is excluded by .cursorignore', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-viz-cursorignore-'));
    cpSync(E2E, dir, { recursive: true });
    const ticketRel = 'app-common/src/main/java/com/e2e/common/entity/Ticket.java';
    writeFileSync(path.join(dir, '.cursorignore'), `${ticketRel}\n`, 'utf8');
    const scan = await scanProject(dir);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = buildFocusGraph(scan, ticketId, { depth: 2, workspaceRoot: dir });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') {
      return;
    }
    expect(result.graph.nodes).toEqual([]);
    expect(result.graph.edges).toEqual([]);
    expect(result.graph.centerId).toBe(ticketId);
  });

  it('deterministic JSON across repeated focus graph builds', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const a = buildFocusGraph(scan, ticketId, { depth: 2, maxNodes: 40 });
    const b = buildFocusGraph(scan, ticketId, { depth: 2, maxNodes: 40 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});