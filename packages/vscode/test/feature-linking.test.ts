import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import {
  buildFeatureBindings,
  collectCoverageIds,
  unionEntitySliceIds,
} from '../src/tree/feature-linking.js';
import { buildProjectIndexes } from '../src/tree/indexes.js';

const E2E = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);

describe('feature-linking', () => {
  it('binds ticket views, menu, liquibase, and messages to Ticket entity', async () => {
    const result = await scanProject(E2E);
    const indexes = buildProjectIndexes(result);
    const bindings = buildFeatureBindings(result, indexes);

    const ticket = result.entities.find((e) => e.entityName === 'e2e_Ticket');
    expect(ticket).toBeDefined();

    const viewIds = bindings.viewsByEntityId.get(ticket!.id);
    expect(viewIds?.size).toBeGreaterThan(0);
    expect([...viewIds!].some((id) => result.views.find((v) => v.id === id)?.viewId === 'Ticket.list')).toBe(
      true,
    );

    const menuIds = bindings.menuItemIdsByEntityId.get(ticket!.id);
    expect(menuIds && menuIds.size > 0).toBe(true);

    const lb = bindings.liquibaseOpIdsByEntityId.get(ticket!.id);
    expect(lb && lb.size > 0).toBe(true);

    const msgs = bindings.messageEntryIdsByEntityId.get(ticket!.id);
    expect(msgs && msgs.size > 0).toBe(true);
  });

  it('keeps lossless view and role coverage across entity slices and shared', async () => {
    const result = await scanProject(E2E);
    const indexes = buildProjectIndexes(result);
    const bindings = buildFeatureBindings(result, indexes);
    const coverage = collectCoverageIds(result);

    const inEntityViews = unionEntitySliceIds(bindings, 'views');
    const allViews = new Set([...inEntityViews, ...bindings.sharedViewIds]);
    expect(allViews).toEqual(coverage.viewIds);

    const inEntityRoles = unionEntitySliceIds(bindings, 'roles');
    const allRoles = new Set([...inEntityRoles, ...bindings.sharedRoleIds]);
    expect(allRoles).toEqual(coverage.roleIds);

    const inEntityLb = unionEntitySliceIds(bindings, 'liquibase');
    const allLb = new Set([...inEntityLb, ...bindings.sharedLiquibaseOpIds]);
    expect(allLb).toEqual(coverage.liquibaseOpIds);

    const inEntityMenu = unionEntitySliceIds(bindings, 'menu');
    const allMenu = new Set([...inEntityMenu, ...bindings.sharedMenuItemIds]);
    expect(allMenu).toEqual(coverage.menuItemIds);
  });
});