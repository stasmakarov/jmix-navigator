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
});