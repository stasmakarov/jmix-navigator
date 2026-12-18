import { describe, expect, it } from 'vitest';

import {
  entityNodeId,
  queryNeighbors,
  queryPathsBetween,
  scanProject,
  viewNodeId,
} from '../src/index.js';

const E2E = 'test/fixtures/jmix-composite-e2e';

describe('graph queries', () => {
  it('neighbors includes Ticket list view and related entities at depth 1', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = queryNeighbors(scan, { target: ticketId, depth: 1 });
    expect(result.error).toBeUndefined();
    const nodeIds = result.nodes.map((n) => n.id);
    expect(nodeIds).toContain(ticketId);
    expect(nodeIds).toContain(viewNodeId('Ticket.list'));
    expect(result.edges.some((e) => e.kind === 'lists' && e.to === ticketId)).toBe(true);
    expect(result.nodes.every((n) => n.provenance.source.file.length > 0)).toBe(true);
    expect(result.edges.every((e) => e.provenance.extractor.length > 0)).toBe(true);
  });

  it('neighbors respects edgeKinds filter', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = queryNeighbors(scan, {
      target: ticketId,
      depth: 1,
      edgeKinds: ['grants'],
      direction: 'in',
    });
    expect(result.edges.every((e) => e.kind === 'grants')).toBe(true);
    expect(result.edges.length).toBeGreaterThan(0);
  });

  it('paths_between finds role grant path to Ticket', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const readerRole = scan.roles.find((r) => r.code === 'ticket-reader');
    expect(readerRole).toBeDefined();
    const result = queryPathsBetween(scan, {
      from: ticketId,
      to: readerRole!.id,
      maxDepth: 2,
    });
    expect(result.error).toBeUndefined();
    expect(result.paths.length).toBeGreaterThanOrEqual(1);
    expect(result.paths[0]!.edges[0]!.kind).toBe('grants');
    expect(result.paths[0]!.edges[0]!.from).toBe(readerRole!.id);
    expect(result.paths[0]!.edges[0]!.to).toBe(ticketId);
  });

  it('paths_between returns empty paths when disconnected within depth', async () => {
    const scan = await scanProject(E2E);
    const result = queryPathsBetween(scan, {
      from: viewNodeId('Ticket.list'),
      to: viewNodeId('Ticket.detail'),
      maxDepth: 1,
    });
    expect(result.error).toBeUndefined();
    expect(result.paths).toEqual([]);
  });

  it('paths_between errors on unknown node', async () => {
    const scan = await scanProject(E2E);
    const result = queryPathsBetween(scan, {
      from: entityNodeId('com.e2e.common.entity.Ticket'),
      to: 'no-such-node',
      maxDepth: 2,
    });
    expect(result.error).toBe('unknown_to');
  });

  it('query results are deterministic across repeated calls', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const a = queryNeighbors(scan, { target: ticketId, depth: 2, nodeLimit: 50 });
    const b = queryNeighbors(scan, { target: ticketId, depth: 2, nodeLimit: 50 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});