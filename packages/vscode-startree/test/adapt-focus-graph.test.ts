import { describe, expect, it } from 'vitest';

import { adaptFocusGraphToPoincare } from '../src/adapt-focus-graph.js';
import type { FocusGraph } from 'jmix-navigator/api';

function sampleGraph(overrides: Partial<FocusGraph> = {}): FocusGraph {
  return {
    centerId: 'entity:com.example.Ticket',
    truncated: false,
    stats: { nodeCount: 4, edgeCount: 2, depth: 1, truncated: false },
    nodes: [
      {
        id: 'entity:com.example.Ticket',
        label: 'Ticket',
        kind: 'entity',
        metadata: { file: 'Ticket.java', line: 10, confidence: 'high' },
      },
      {
        id: 'view:Ticket.detail',
        label: 'Ticket.detail',
        kind: 'view',
        metadata: {},
      },
      {
        id: 'role:admin',
        label: 'admin',
        kind: 'role',
        metadata: {},
      },
      {
        id: 'bean:svc',
        label: 'TicketService',
        kind: 'bean',
        metadata: {},
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'entity:com.example.Ticket',
        target: 'view:Ticket.detail',
        directed: true,
        relation: 'opens',
      },
      {
        id: 'e2',
        source: 'role:admin',
        target: 'view:Ticket.detail',
        directed: true,
        relation: 'grants',
      },
      {
        id: 'dangling',
        source: 'entity:com.example.Ticket',
        target: 'missing:node',
        directed: false,
        relation: 'refs',
      },
    ],
    ...overrides,
  };
}

describe('adaptFocusGraphToPoincare', () => {
  it('drops dangling edges and preserves metadata', () => {
    const out = adaptFocusGraphToPoincare(sampleGraph());
    expect(out.edges.some((e) => e.target === 'missing:node')).toBe(false);
    const ticket = out.nodes.find((n) => n.id === 'entity:com.example.Ticket');
    expect(ticket?.metadata?.file).toBe('Ticket.java');
    expect(ticket?.metadata?.kind).toBe('entity');
  });

  it('filters by kind buckets without removing center', () => {
    const out = adaptFocusGraphToPoincare(sampleGraph(), {
      kindFilter: {
        entity: true,
        view: false,
        role: false,
        module: false,
        service: false,
        changeset: false,
      },
    });
    expect(out.nodes.map((n) => n.id)).toEqual(['entity:com.example.Ticket']);
    expect(out.edges).toHaveLength(0);
    expect(out.initialFocus).toBe('entity:com.example.Ticket');
  });

  it('handles empty and undefined graph', () => {
    expect(adaptFocusGraphToPoincare(undefined).nodes).toHaveLength(0);
    expect(
      adaptFocusGraphToPoincare(
        sampleGraph({ nodes: [], edges: [], centerId: 'entity:x' }),
      ).initialFocus,
    ).toBe('entity:x');
  });
});