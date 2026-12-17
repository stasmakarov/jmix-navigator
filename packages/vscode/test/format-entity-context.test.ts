import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entityNodeId, scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { formatEntityContextMarkdown } from '../src/context/format-entity-context.js';

const CORE_FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures',
);

describe('formatEntityContextMarkdown', () => {
  it('includes provenance, attributes, and relations for Order', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const order = result.entities.find((e) => e.fqn === 'com.fixture.entity.Order');
    expect(order).toBeDefined();

    const md = formatEntityContextMarkdown(result, order!.id);
    expect(md).toContain('# ');
    expect(md).toContain('com.fixture.entity.Order');
    expect(md).toContain('(explicit)');
    expect(md).toMatch(/`[^`]+\.java:\d+`/);
    expect(md).toContain('## Attributes');
    expect(md).toContain('## Relations');
  });

  it('lists views and cross-module bindings for Ticket in composite e2e', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-composite-e2e'));
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const md = formatEntityContextMarkdown(result, ticketId);

    expect(md).toContain('com.e2e.common.entity.Ticket');
    expect(md).toContain('app-common-root');
    expect(md).toContain('## Views using this entity');
    expect(md).toContain('Ticket.list');
    expect(md).toContain('ticketsDc');
    expect(md).toContain('(explicit)');

    const adminDto = result.entities.find((e) => e.fqn === 'com.e2e.admin.entity.AdminReportDto');
    expect(adminDto).toBeDefined();
    const dtoMd = formatEntityContextMarkdown(result, adminDto!.id);
    expect(dtoMd).toContain('DTO entity');
    expect(dtoMd).toContain('app-admin-root');
  });

  it('includes duplicate entity conflict when present', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const dup = result.entities.find((e) => e.entityName === 'fixt_Dup');
    expect(result.conflicts.some((c) => c.symbol === 'fixt_Dup')).toBe(true);
    expect(dup).toBeDefined();

    const md = formatEntityContextMarkdown(result, dup!.id);
    expect(md).toContain('## Issues involving this entity');
    expect(md).toContain('duplicate-entity-name');
  });
});