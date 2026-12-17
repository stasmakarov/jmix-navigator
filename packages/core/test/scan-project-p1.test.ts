import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { entityMessageKeys, scanProject } from '../src/index.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);

describe('scanProject — P1 fact domains', () => {
  it('extracts roles, liquibase, messages, menu, and cross-links', async () => {
    const result = await scanProject(E2E_ROOT);

    expect(result.roles.length).toBeGreaterThanOrEqual(3);
    expect(result.roleEntityPolicies.length).toBeGreaterThan(0);
    expect(result.liquibaseChangelogs.length).toBeGreaterThanOrEqual(1);
    expect(result.liquibaseOperations.some((o) => o.columnNames?.includes('ID'))).toBe(true);
    expect(result.messageEntries.length).toBeGreaterThan(2);
    expect(result.menuItems.some((i) => i.resolvedViewId === 'Ticket.list')).toBe(true);

    const ticket = result.entities.find((e) => e.entityName === 'e2e_Ticket');
    expect(ticket).toBeDefined();
    const ticketTableOp = result.liquibaseOperations.find(
      (o) => o.kind === 'createTable' && o.entityId === ticket?.id,
    );
    expect(ticketTableOp?.tableLinkConfidence).toBe('derived');

    const assetOp = result.liquibaseOperations.find(
      (o) => o.tableName === 'E2E_ASSET' && o.kind === 'addColumn',
    );
    expect(assetOp?.tableLinkConfidence).toBe('explicit');

    const wildUnresolved = result.unresolved.filter((u) => u.symbol === '*');
    expect(wildUnresolved).toHaveLength(0);

    if (ticket) {
      const msgs = entityMessageKeys(result.messageEntries, ticket);
      expect(msgs.some((m) => m.key.includes('e2e_Ticket'))).toBe(true);
    }
  });
});