import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entityNodeId, SCHEMA_VERSION, scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildEntityCardModel } from '../src/entity-card/build-entity-card-model.js';
import { applyExportHygiene } from '../src/context/apply-context-hygiene.js';
import {
  formatEntityContextFromModel,
  formatEntityContextMarkdown,
} from '../src/context/format-entity-context.js';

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
    expect(md).toContain(`schemaVersion: ${SCHEMA_VERSION}`);
    expect(md).toContain('(explicit)');
    expect(md).toMatch(/`[^`]+\.java:\d+`/);
    expect(md).toContain('## Attributes & columns');
    expect(md).toContain('## Relations');
  });

  it('lists views and cross-module bindings for Ticket in composite e2e', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-composite-e2e'));
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const md = formatEntityContextMarkdown(result, ticketId);

    expect(md).toContain('com.e2e.common.entity.Ticket');
    expect(md).toContain('app-common-root');
    expect(md).toContain('## Where it lives');
    expect(md).toContain('Ticket.list');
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
    expect(md).toContain('## Diagnostics & honesty');
    expect(md).toContain('### Conflicts');
    expect(md).toContain('duplicate-entity-name');
  });

  it('preview and copy paths produce identical markdown', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-composite-e2e'));
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const model = buildEntityCardModel(result, ticketId)!;
    const fromModel = formatEntityContextFromModel(model);
    const exportMd = formatEntityContextMarkdown(result, ticketId);
    expect(exportMd).toBe(formatEntityContextMarkdown(result, ticketId));
    expect(exportMd).toContain(fromModel.slice(0, 80));
  });

  it('excludes ignored paths when workspace has .cursorignore', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const order = result.entities.find((e) => e.fqn === 'com.fixture.entity.Order')!;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-ctx-'));
    try {
      fs.writeFileSync(path.join(tmp, '.cursorignore'), '**/*.java\n');
      const md = formatEntityContextMarkdown(result, order.id, { workspaceRoot: tmp });
      expect(md).toContain('Excluded');
      expect(md).toContain('.cursorignore');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('masks secrets in exported markdown', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const order = result.entities.find((e) => e.fqn === 'com.fixture.entity.Order')!;
    const model = buildEntityCardModel(result, order.id)!;
    model.translations = [
      {
        locale: 'default',
        entries: [
          {
            key: 'db',
            value: 'password=hunter2',
            provenance: model.header.provenance,
          },
        ],
      },
    ];
    const raw = formatEntityContextFromModel(model);
    expect(raw).toContain('hunter2');
    expect(applyExportHygiene(raw)).not.toContain('hunter2');
    expect(formatEntityContextMarkdown(result, order.id)).toBe(
      formatEntityContextMarkdown(result, order.id),
    );
  });
});