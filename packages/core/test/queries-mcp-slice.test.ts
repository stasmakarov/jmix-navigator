import { describe, expect, it } from 'vitest';

import {
  entityNodeId,
  listRolesForEntity,
  listRolesForView,
  listViewsForEntity,
  scanProject,
  viewNodeId,
} from '../src/index.js';

const E2E = 'test/fixtures/jmix-composite-e2e';

describe('MCP slice queries', () => {
  it('listViewsForEntity returns Ticket list and detail with relation kinds', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = listViewsForEntity(scan, ticketId);
    expect(result.matchCount).toBeGreaterThanOrEqual(2);
    const list = result.views.find((v) => v.viewId === 'Ticket.list');
    const detail = result.views.find((v) => v.viewId === 'Ticket.detail');
    expect(list?.relationKind).toBe('list');
    expect(list?.lookup).toBe(true);
    expect(list?.evidence.some((e) => e.includes('@LookupComponent'))).toBe(true);
    expect(detail?.relationKind).toBe('detail');
  });

  it('listRolesForEntity finds explicit and wildcard grants on Ticket', async () => {
    const scan = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const result = listRolesForEntity(scan, ticketId);
    const reader = result.roles.find((r) => r.code === 'ticket-reader');
    expect(reader?.grantKind).toBe('explicit');
    expect(reader?.actions).toContain('READ');
    const wildcard = result.roles.find((r) => r.code === 'wildcard-pack');
    expect(wildcard?.grantKind).toBe('wildcard');
    expect(result.roles.every((r) => r.roleKind === 'resource')).toBe(true);
  });

  it('listRolesForView includes ticket-reader explicit grant and menu item', async () => {
    const scan = await scanProject(E2E);
    const result = listRolesForView(scan, viewNodeId('Ticket.list'));
    expect(result).toBeDefined();
    const reader = result!.roles.find((r) => r.code === 'ticket-reader');
    expect(reader?.policies.some((p) => p.grantKind === 'explicit')).toBe(true);
    expect(result!.menuItems.some((m) => m.itemId === 'tickets')).toBe(true);
  });
});