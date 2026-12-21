import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildByFeatureTree } from '../src/tree/build-by-feature-tree.js';
import { buildFeatureBindings, unionEntitySliceIds } from '../src/tree/feature-linking.js';
import { buildProjectIndexes } from '../src/tree/indexes.js';
import { ROOT_ID } from '../src/tree/tree-helpers.js';

const E2E = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);
const ENTITIES_MINI = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-entities-mini',
);

function childLabels(model: ReturnType<typeof buildByFeatureTree>, parentId: string): string[] {
  return (model.childrenByParentId.get(parentId) ?? []).map((n) => n.label);
}

describe('buildByFeatureTree', () => {
  it('exposes Features by Entity and Shared / Unbound', async () => {
    const result = await scanProject(E2E);
    const model = buildByFeatureTree(result);
    const underRoot = childLabels(model, ROOT_ID);
    expect(underRoot).toEqual(
      expect.arrayContaining(['Project Properties', 'Features (by Entity)', 'Shared / Unbound']),
    );
    expect(model.childrenByParentId.get('section:features-by-entity')?.length).toBeGreaterThan(0);
    expect(childLabels(model, 'section:shared-unbound')).toEqual(
      expect.arrayContaining(['Enums']),
    );
  });

  it('omits empty feature subsections for an entity', async () => {
    const result = await scanProject(E2E);
    const model = buildByFeatureTree(result);
    const ticket = result.entities.find((e) => e.entityName === 'e2e_Ticket');
    expect(ticket).toBeDefined();
    const entityNodeId = `tree:entity:${ticket!.id}`;
    const slices = childLabels(model, entityNodeId);
    expect(slices).toContain('Attributes');
    expect(slices).toContain('Views');
    expect(slices).not.toContain('(none)');
  });

  it('places unbound views in shared bucket when present', async () => {
    const result = await scanProject(E2E);
    const indexes = buildProjectIndexes(result);
    const bindings = buildFeatureBindings(result, indexes);
    const model = buildByFeatureTree(result);

    if (bindings.sharedViewIds.size === 0) {
      return;
    }
    const sharedViews = childLabels(model, 'shared:views');
    expect(sharedViews.length).toBe(bindings.sharedViewIds.size);

    const entityViews = unionEntitySliceIds(bindings, 'views');
    for (const id of bindings.sharedViewIds) {
      expect(entityViews.has(id)).toBe(false);
    }
  });

  it('shows Data Containers under view nodes in feature mode', async () => {
    const result = await scanProject(E2E);
    const model = buildByFeatureTree(result);
    const view = result.views.find((v) => v.viewId === 'Ticket.list');
    expect(view).toBeDefined();
    const containers = result.viewDataContainers.filter((dc) => dc.viewId === view!.viewId);
    expect(containers.length).toBeGreaterThan(0);
    const sectionId = `view:${view!.id}:containers`;
    const kids = model.childrenByParentId.get(sectionId) ?? [];
    expect(kids.length).toBe(containers.length);
    expect(kids.every((n) => n.label !== '(none)')).toBe(true);
  });

  it('lists each shared role policy once per entity in feature mode', async () => {
    const result = await scanProject(ENTITIES_MINI);
    const model = buildByFeatureTree(result);
    const role = result.roles.find((r) => r.code === 'customer-order');
    expect(role).toBeDefined();
    const customer = result.entities.find((e) => e.fqn === 'com.fixture.entity.Customer');
    const order = result.entities.find((e) => e.fqn === 'com.fixture.entity.Order');
    expect(customer).toBeDefined();
    expect(order).toBeDefined();

    const expectedPolicies = result.roleEntityPolicies.filter((p) => p.roleId === role!.id);
    expect(expectedPolicies.length).toBeGreaterThanOrEqual(2);

    for (const entity of [customer!, order!]) {
      const roleNodeId = `tree:role:${entity.id}:${role!.id}`;
      const policySectionId = `role:${entity.id}:${role!.id}:entity`;
      const policies = model.childrenByParentId.get(policySectionId) ?? [];
      expect(policies).toHaveLength(expectedPolicies.length);
      const labels = policies.map((p) => p.label);
      expect(new Set(labels).size).toBe(labels.length);
      expect(model.childrenByParentId.get(roleNodeId)?.length).toBeGreaterThan(0);
    }
  });
});