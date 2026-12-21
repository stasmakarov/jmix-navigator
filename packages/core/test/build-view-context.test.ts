import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { scanProject, viewNodeId } from '../src/index.js';
import { buildViewContextModel } from '../src/context/build-view-context-model.js';
import { filterViewContextForExport } from '../src/context/apply-context-hygiene.js';
import { parseCursorIgnoreContent } from '../src/context/cursorignore.js';

const E2E = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/jmix-composite-e2e');

describe('buildViewContextModel', () => {
  it('builds Ticket.list passport with containers, roles, menu, diagnostics buckets', async () => {
    const scan = await scanProject(E2E);
    const viewId = viewNodeId('Ticket.list');
    const model = buildViewContextModel(scan, viewId);
    expect(model).toBeDefined();
    expect(model!.header.viewId).toBe('Ticket.list');
    expect(model!.header.route).toBe('tickets');
    expect(model!.header.descriptorFile).toContain('ticket-list-view.xml');
    expect(model!.dataContainers.length).toBeGreaterThan(0);
    expect(model!.dataContainers.some((dc) => dc.entityFqn?.includes('Ticket'))).toBe(true);
    expect(model!.menuItems.some((m) => m.itemId === 'tickets')).toBe(true);

    const ticketReader = model!.roles.find((r) => r.code === 'ticket-reader');
    expect(ticketReader).toBeDefined();
    const listPolicy = ticketReader!.policies.find((p) => p.viewIds.includes('Ticket.list'));
    expect(listPolicy?.grantKind).toBe('explicit');
    expect(listPolicy?.viewIds).toEqual(expect.arrayContaining(['Ticket.list', 'unknown.view']));

    expect(model!.diagnostics).toMatchObject({
      violations: expect.any(Array),
      unknown: expect.any(Array),
      parseErrors: expect.any(Array),
      otherGaps: expect.any(Array),
      unresolved: expect.any(Array),
      conflicts: expect.any(Array),
    });
  });

  it('redacts descriptorPath when descriptor file is excluded by .cursorignore', async () => {
    const scan = await scanProject(E2E);
    const viewId = viewNodeId('Ticket.list');
    const built = buildViewContextModel(scan, viewId)!;

    const rules = parseCursorIgnoreContent('**/ticket-list-view.xml\n')!;
    const { model } = filterViewContextForExport(built, rules);

    expect(model.header.descriptorFile).toBe('[excluded]');
    expect(model.header.descriptorPath).toBe('[excluded]');
    expect(model.header.descriptorProvenance?.file).toBe('[excluded]');
  });
});