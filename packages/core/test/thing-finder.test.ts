import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { scanProject, searchBusinessTerms } from '../src/index.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);

function facetTotal(facets: { byKind: Record<string, number | undefined> }): number {
  return Object.values(facets.byKind).reduce((sum, n) => sum + (n ?? 0), 0);
}

describe('searchBusinessTerms', () => {
  it('finds Latin and Cyrillic message values, entities, views, menus, and reports facets', async () => {
    const scan = await scanProject(E2E_ROOT);

    const ticketEn = searchBusinessTerms(scan, 'e2e Ticket');
    expect(ticketEn.totalHits).toBeGreaterThan(0);
    expect(ticketEn.hits.some((h) => h.kind === 'message' && h.matchedIn.includes('message'))).toBe(
      true,
    );
    expect(ticketEn.hits.some((h) => h.kind === 'entity')).toBe(true);
    expect(facetTotal(ticketEn.facets)).toBe(ticketEn.totalHits);
    expect(Object.keys(ticketEn.facets.byModule).length).toBeGreaterThan(0);

    const ticketRu = searchBusinessTerms(scan, 'тикет');
    expect(ticketRu.hits.some((h) => h.kind === 'message' && /тикет/i.test(h.matchedText))).toBe(
      true,
    );

    const viewHit = searchBusinessTerms(scan, 'Ticket.list');
    expect(viewHit.hits.some((h) => h.kind === 'view' && h.label === 'Ticket.list')).toBe(true);

    const menuHit = searchBusinessTerms(scan, 'tickets');
    expect(menuHit.hits.some((h) => h.kind === 'menu')).toBe(true);

    const roleHit = searchBusinessTerms(scan, 'ticket-reader');
    expect(roleHit.hits.some((h) => h.kind === 'role')).toBe(true);
  });

  it('matches attribute names and respects module filter', async () => {
    const scan = await scanProject(E2E_ROOT);
    const priority = searchBusinessTerms(scan, 'priority');
    expect(priority.hits.some((h) => h.kind === 'attribute' && h.label.includes('priority'))).toBe(
      true,
    );

    const scoped = searchBusinessTerms(scan, 'Ticket', { moduleName: 'app-common-root' });
    expect(scoped.hits.every((h) => h.module === 'app-common-root' || h.module === undefined)).toBe(
      true,
    );
    expect(scoped.totalHits).toBeGreaterThan(0);
  });

  it('requires all tokens on multi-word queries (AND semantics)', async () => {
    const scan = await scanProject(E2E_ROOT);
    const both = searchBusinessTerms(scan, 'e2e Ticket');
    expect(both.totalHits).toBeGreaterThan(0);

    const missingToken = searchBusinessTerms(scan, 'Ticket zzznotfound');
    expect(missingToken.totalHits).toBe(0);

    const singleTokenNoise = searchBusinessTerms(scan, 'e2e', { limit: 500 });
    const twoTokens = searchBusinessTerms(scan, 'e2e Ticket', { limit: 500 });
    expect(twoTokens.totalHits).toBeLessThanOrEqual(singleTokenNoise.totalHits);
  });

  it('returns nothing for empty query', async () => {
    const scan = await scanProject(E2E_ROOT);
    const empty = searchBusinessTerms(scan, '   ');
    expect(empty.totalHits).toBe(0);
    expect(empty.hits).toHaveLength(0);
  });
});