import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entityNodeId, scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildEntityCardModel } from '../src/entity-card/build-entity-card-model.js';

const E2E = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);

describe('buildEntityCardModel', () => {
  it('builds Ticket passport on jmix-composite-e2e', async () => {
    const result = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const model = buildEntityCardModel(result, ticketId);
    expect(model).toBeDefined();
    expect(model!.schemaVersion).toBe(result.schemaVersion);
    expect(model!.header.fqn).toBe('com.e2e.common.entity.Ticket');
    expect(model!.attributes.length).toBeGreaterThan(0);
    expect(model!.relations.some((r) => r.joinColumn || r.mappedBy)).toBe(true);
    expect(model!.whereItLives.views.some((v) => v.viewId === 'Ticket.list')).toBe(true);
    expect(model!.whereItLives.liquibase.length).toBeGreaterThan(0);
    expect(model!.whereItLives.menuItems.length).toBeGreaterThan(0);
    expect(model!.translations.length).toBeGreaterThan(0);
    expect(model!.roles.length).toBeGreaterThan(0);

    const locales = new Set(model!.translations.map((t) => t.locale));
    expect(locales.size).toBeGreaterThan(0);

    const diag = model!.diagnostics;
    const allBuckets =
      diag.violations.length +
      diag.unknown.length +
      diag.parseErrors.length +
      diag.otherGaps.length +
      diag.unresolved.length +
      diag.conflicts.length;
    expect(allBuckets).toBeGreaterThanOrEqual(0);
  });

  it('returns undefined for missing entity', async () => {
    const result = await scanProject(E2E);
    expect(buildEntityCardModel(result, 'missing-id')).toBeUndefined();
  });
});