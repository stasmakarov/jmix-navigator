import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildTreeModel, indexTreeNodes, ROOT_ID } from '../src/tree/build-tree-model.js';
import { useModuleTags, buildProjectIndexes } from '../src/tree/indexes.js';
import { resolveTreeIconId } from '../src/tree/node-icons.js';
import {
  nodeHasExpandableChildren,
  treeCollapsibleState,
} from '../src/tree/tree-collapsible.js';

const CORE_FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures',
);

function childLabels(model: ReturnType<typeof buildTreeModel>, parentId: string): string[] {
  return (model.childrenByParentId.get(parentId) ?? []).map((n) => n.label);
}

describe('buildTreeModel', () => {
  it('wraps content under project root with Project Properties and section counts', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const model = buildTreeModel(result);

    expect(model.roots).toHaveLength(1);
    expect(model.roots[0].kind).toBe('projectRoot');
    expect(model.roots[0].label).toBe('jmix-entities-mini');
    expect(model.roots[0].iconId).toBe('project');

    const underRoot = childLabels(model, ROOT_ID);
    expect(underRoot).toEqual(
      expect.arrayContaining([
        'Project Properties',
        'Entities',
        'Views',
        'Enums',
        'Roles',
        'Liquibase',
        'Messages',
        'Menu',
      ]),
    );

    const propsChildren = childLabels(model, 'section:project-properties');
    expect(propsChildren.some((l) => l.startsWith('Jmix version:'))).toBe(true);
  });

  it('builds entity attributes, relations, and view refs from jmix-entities-mini', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const model = buildTreeModel(result);
    const nodes = indexTreeNodes(model);

    const customer = result.entities.find((e) => e.fqn === 'com.fixture.entity.Customer');
    expect(customer).toBeDefined();
    const entityNodeId = `tree:entity:${customer!.id}`;
    const entityNode = nodes.get(entityNodeId);
    expect(entityNode?.kind).toBe('entity');
    expect(entityNode?.location?.file).toContain('Customer.java');
    expect(entityNode?.iconId).toBe('symbol-class');

    const attrs = childLabels(model, `entity:${customer!.id}:attrs`);
    expect(attrs.some((l) => l.startsWith('name:'))).toBe(true);

    const order = result.entities.find((e) => e.fqn === 'com.fixture.entity.Order');
    const relLabels = childLabels(model, `entity:${order!.id}:rels`);
    expect(relLabels.length).toBeGreaterThanOrEqual(4);
  });

  it('builds view controller and descriptor as leaf sourceFile nodes', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-views-mini'));
    const model = buildTreeModel(result);

    const list = result.views.find((v) => v.viewId === 'Order.list');
    expect(list).toBeDefined();
    const viewNodeId = `tree:view:${list!.id}`;
    const topChildren = model.childrenByParentId.get(viewNodeId) ?? [];
    const controller = topChildren.find((n) => n.label === 'Controller');
    const descriptor = topChildren.find((n) => n.label === 'Descriptor XML');
    expect(controller?.kind).toBe('sourceFile');
    expect(descriptor?.kind).toBe('sourceFile');
    expect(controller?.iconId).toBe('file-code');
    expect(descriptor?.iconId).toBe('code');
    expect(nodeHasExpandableChildren(controller!, model)).toBe(false);
    expect(nodeHasExpandableChildren(descriptor!, model)).toBe(false);
  });

  it('strips dominant prefix in labels but keeps full id in tooltip', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-project-props-mini'));
    const model = buildTreeModel(result);
    const nodes = indexTreeNodes(model);

    const customer = result.entities.find((e) => e.entityName === 'props_Customer');
    expect(customer).toBeDefined();
    const node = nodes.get(`tree:entity:${customer!.id}`);
    expect(node?.label).toBe('Customer');
    expect(node?.tooltip).toContain('props_Customer');
    expect(node?.tooltip).toContain(customer!.fqn);
  });

  it('uses module tags and diagnostics structure for jmix-composite-e2e', async () => {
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

    const underRoot = childLabels(model, ROOT_ID);
    expect(underRoot).toContain('Diagnostics');
    const diagChildren = childLabels(model, 'section:diagnostics');
    expect(diagChildren).toEqual(
      expect.arrayContaining(['Consistency', 'Parse & references']),
    );
  });

  it('assigns theme icons for section kinds', () => {
    expect(resolveTreeIconId('entity', undefined)).toBe('symbol-class');
    expect(resolveTreeIconId('view', undefined)).toBe('window');
    expect(resolveTreeIconId('enum', undefined)).toBe('symbol-enum');
    expect(resolveTreeIconId('role', undefined)).toBe('shield');
  });

  it('uses collapsible none for Controller and Descriptor XML leaves', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-views-mini'));
    const model = buildTreeModel(result);
    const list = result.views.find((v) => v.viewId === 'Order.list')!;
    const children = model.childrenByParentId.get(`tree:view:${list.id}`) ?? [];
    const controller = children.find((c) => c.label === 'Controller')!;
    const descriptor = children.find((c) => c.label === 'Descriptor XML')!;

    expect(treeCollapsibleState(controller, model)).toBe('none');
    expect(treeCollapsibleState(descriptor, model)).toBe('none');
  });

  it('builds feature mode without rescanning', async () => {
    const result = await scanProject(path.join(CORE_FIXTURES, 'jmix-entities-mini'));
    const typeModel = buildTreeModel(result, { mode: 'type' });
    const featureModel = buildTreeModel(result, { mode: 'feature' });
    expect(childLabels(featureModel, ROOT_ID)).toContain('Features (by Entity)');
    expect(childLabels(typeModel, ROOT_ID)).toContain('Entities');
  });
});