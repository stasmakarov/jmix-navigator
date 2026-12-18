import { describe, expect, it } from 'vitest';

import {
  attributeNodeId,
  enumNodeId,
  entityNodeId,
  queryNeighbors,
  queryPathsBetween,
  scanProject,
  viewNodeId,
} from '../src/index.js';

const E2E = 'test/fixtures/jmix-composite-e2e';
const ENUM_ID_FIELD = 'test/fixtures/jmix-enum-id-field-mini';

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

  it('neighbors only returns edges whose endpoints are both in nodes (truncation)', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = queryNeighbors(scan, { target: ticketId, depth: 3, nodeLimit: 5 });
    expect(result.truncated).toBe(true);
    const ids = new Set(result.nodes.map((n) => n.id));
    for (const edge of result.edges) {
      expect(ids.has(edge.from)).toBe(true);
      expect(ids.has(edge.to)).toBe(true);
    }
  });

  it('links String id field to enum via getter/setter accessor types (Jmix pattern)', async () => {
    const scan = await scanProject(ENUM_ID_FIELD);
    const workItemId = entityNodeId('com.fixture.enumid.TaskItem');
    const enumId = enumNodeId('com.fixture.enumid.TaskState');
    const attrId = attributeNodeId('com.fixture.enumid.TaskItem', 'state');
    const statusAttr = scan.attributes.find((a) => a.id === attrId);
    expect(statusAttr?.javaType).toBe('String');
    expect(statusAttr?.enumTypeFqn).toBe('com.fixture.enumid.TaskState');

    const aroundEnum = queryNeighbors(scan, { target: enumId, depth: 1, direction: 'in' });
    expect(aroundEnum.nodes.some((n) => n.id === attrId)).toBe(true);
    expect(
      aroundEnum.edges.some((e) => e.kind === 'uses' && e.from === attrId && e.to === enumId),
    ).toBe(true);

    const path = queryPathsBetween(scan, { from: enumId, to: workItemId, maxDepth: 3 });
    expect(path.error).toBeUndefined();
    expect(path.paths.length).toBeGreaterThanOrEqual(1);
  });

  it('neighbors on enum includes attribute uses edge', async () => {
    const scan = await scanProject(E2E);
    const priorityEnum = enumNodeId('com.e2e.common.entity.Priority');
    const result = queryNeighbors(scan, { target: priorityEnum, depth: 1 });
    expect(result.error).toBeUndefined();
    expect(result.nodes.some((n) => n.id === priorityEnum)).toBe(true);
    const priorityAttr = attributeNodeId('com.e2e.common.entity.Ticket', 'priority');
    expect(result.nodes.some((n) => n.id === priorityAttr)).toBe(true);
    expect(
      result.edges.some(
        (e) => e.kind === 'uses' && e.from === priorityAttr && e.to === priorityEnum,
      ),
    ).toBe(true);
  });

  it('neighbors errors when target resolves but is not part of the built graph', async () => {
    const scan = await scanProject(E2E);
    const idAttr = attributeNodeId('com.e2e.common.entity.Ticket', 'id');
    expect(scan.attributes.some((a) => a.id === idAttr)).toBe(true);
    const result = queryNeighbors(scan, { target: idAttr });
    expect(result.error).toBe('not_found');
  });

  it('query results are deterministic across repeated calls', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const a = queryNeighbors(scan, { target: ticketId, depth: 2, nodeLimit: 50 });
    const b = queryNeighbors(scan, { target: ticketId, depth: 2, nodeLimit: 50 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});