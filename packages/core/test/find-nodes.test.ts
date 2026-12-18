import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { findNodes, scanProject } from '../src/index.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

const MINI_ROOT = path.join(FIXTURES, 'jmix-entities-mini');
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');

describe('findNodes', () => {
  it('finds an entity by FQN and by short entity name', async () => {
    const scan = await scanProject(MINI_ROOT);

    const byFqn = findNodes(scan, { query: 'com.fixture.entity.Customer' });
    expect(byFqn.matchCount).toBe(1);
    expect(byFqn.matches[0]?.kind).toBe('entity');
    expect(byFqn.matches[0]?.nodeId).toBe(
      scan.entities.find((e) => e.fqn === 'com.fixture.entity.Customer')?.id,
    );

    const byShort = findNodes(scan, { query: 'fixt_Customer' });
    expect(byShort.matches.some((m) => m.label === 'fixt_Customer')).toBe(true);
  });

  it('returns ambiguous resolution for duplicate entity short names', async () => {
    const scan = await scanProject(MINI_ROOT);
    const result = findNodes(scan, { query: 'fixt_Dup' });
    expect(result.matchCount).toBe(2);
    expect(result.matches.every((m) => m.kind === 'entity')).toBe(true);
    expect(result.matches.every((m) => m.resolution === 'ambiguous')).toBe(true);
  });

  it('treats the same message key in different locales as resolved', async () => {
    const scan = await scanProject(E2E_ROOT);
    const result = findNodes(scan, {
      query: 'com.e2e.common.entity/e2e_Ticket',
      kind: 'message',
      exact: true,
    });
    expect(result.matchCount).toBeGreaterThanOrEqual(2);
    const locales = new Set(
      result.matches.map((m) => scan.messageEntries.find((e) => e.id === m.nodeId)?.locale),
    );
    expect(locales.has('')).toBe(true);
    expect(locales.has('ru')).toBe(true);
    expect(result.matches.every((m) => m.resolution === 'resolved')).toBe(true);
  });

  it('filters by kind and respects --exact matching', async () => {
    const scan = await scanProject(E2E_ROOT);

    const viewsOnly = findNodes(scan, { query: 'Ticket', kind: 'view' });
    expect(viewsOnly.matches.length).toBeGreaterThan(0);
    expect(viewsOnly.matches.every((m) => m.kind === 'view')).toBe(true);

    const exact = findNodes(scan, { query: 'Ticket.list', exact: true, kind: 'view' });
    expect(exact.matches.every((m) => m.label === 'Ticket.list')).toBe(true);

    const loose = findNodes(scan, { query: 'ticket', kind: 'view' });
    expect(loose.matchCount).toBeGreaterThan(0);
  });

  it('truncates results when limit is exceeded', async () => {
    const scan = await scanProject(E2E_ROOT);
    const full = findNodes(scan, { query: 'e', limit: 50 });
    const capped = findNodes(scan, { query: 'e', limit: 3 });
    expect(full.matchCount).toBeGreaterThan(3);
    expect(capped.matches).toHaveLength(3);
    expect(capped.truncated).toBe(true);
    expect(capped.matchCount).toBe(full.matchCount);
  });

  it('ranks exact matches before prefix and substring', async () => {
    const scan = await scanProject(MINI_ROOT);
    const result = findNodes(scan, { query: 'Order' });
    const kinds = result.matches.map((m) => `${m.kind}:${m.label}`);
    const orderEntityIdx = kinds.findIndex((k) => k.startsWith('entity:') && k.includes('Order'));
    const orderLineIdx = kinds.findIndex((k) => k.includes('OrderLine'));
    expect(orderEntityIdx).toBeGreaterThanOrEqual(0);
    if (orderLineIdx >= 0) {
      expect(orderEntityIdx).toBeLessThan(orderLineIdx);
    }
  });
});