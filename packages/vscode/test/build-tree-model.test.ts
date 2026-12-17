import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildTreeModel, indexTreeNodes } from '../src/tree/build-tree-model.js';
import { useModuleTags, buildProjectIndexes } from '../src/tree/indexes.js';

const CORE_FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures',
);

function childLabels(model: ReturnType<typeof buildTreeModel>, parentId: string): string[] {
  return (model.childrenByParentId.get(parentId) ?? []).map((n) => n.label);
}

describe('buildTreeModel', () => {
  it('builds entity attributes, relations, and view refs from jmix-entities-mini', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const model = buildTreeModel(result);
    const nodes = indexTreeNodes(model);

    expect(model.roots.map((r) => r.label)).toEqual(
      expect.arrayContaining(['Entities', 'Enums', 'Views', 'Diagnostics']),
    );

    const customer = result.entities.find((e) => e.fqn === 'com.fixture.entity.Customer');
    expect(customer).toBeDefined();
    const entityNodeId = `tree:entity:${customer!.id}`;
    const entityNode = nodes.get(entityNodeId);
    expect(entityNode?.kind).toBe('entity');
    expect(entityNode?.location?.file).toContain('Customer.java');

    const attrs = childLabels(model, `entity:${customer!.id}:attrs`);
    expect(attrs.some((l) => l.startsWith('name:'))).toBe(true);

    const order = result.entities.find((e) => e.fqn === 'com.fixture.entity.Order');
    const relLabels = childLabels(model, `entity:${order!.id}:rels`);
    expect(relLabels.length).toBeGreaterThanOrEqual(4);
  });

  it('builds view controller, descriptor, and data containers from jmix-views-mini', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-views-mini'));
    const model = buildTreeModel(result);

    const list = result.views.find((v) => v.viewId === 'Order.list');
    expect(list).toBeDefined();
    const viewNodeId = `tree:view:${list!.id}`;
    const topChildren = childLabels(model, viewNodeId);
    expect(topChildren).toEqual(
      expect.arrayContaining(['Controller', 'Descriptor XML', 'Data Containers']),
    );
  });

  it('uses module tags and cross-module structure for jmix-composite-e2e', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-composite-e2e'));
    const indexes = buildProjectIndexes(result);
    expect(useModuleTags(indexes)).toBe(true);

    const model = buildTreeModel(result);
    const entities = model.childrenByParentId.get('section:entities') ?? [];
    expect(entities.length).toBeGreaterThanOrEqual(8);
    expect(entities.some((e) => e.description?.includes('app-common-root'))).toBe(true);
    expect(entities.some((e) => e.description?.includes('app-admin-root'))).toBe(true);

    const ticket = result.entities.find((e) => e.fqn === 'com.e2e.common.entity.Ticket');
    expect(ticket).toBeDefined();
    const viewRefs = childLabels(model, `entity:${ticket!.id}:views`);
    expect(viewRefs.some((l) => l.includes('Ticket.list'))).toBe(true);

    expect(model.roots.some((r) => r.label === 'Diagnostics')).toBe(true);
    const diagChildren = model.childrenByParentId.get('section:diagnostics') ?? [];
    expect(diagChildren.map((d) => d.label)).toEqual(
      expect.arrayContaining(['Gaps', 'Unresolved']),
    );
  });
});