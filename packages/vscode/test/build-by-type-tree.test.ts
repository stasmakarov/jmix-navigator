import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildByTypeTree } from '../src/tree/build-by-type-tree.js';
import { ROOT_ID } from '../src/tree/tree-helpers.js';
import { treeCollapsibleState } from '../src/tree/tree-collapsible.js';
import { indexTreeNodes } from '../src/tree/build-tree-model.js';

const E2E = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);

const STUDIO_TOP_LEVEL = [
  'Project Properties',
  'Build Scripts',
  'Configuration',
  'Add-ons',
  'Data Stores',
  'Data Model',
  'User Interface',
  'Beans',
  'Security',
  'Endpoints',
  'Deployment',
];

function childLabels(model: ReturnType<typeof buildByTypeTree>, parentId: string): string[] {
  return (model.childrenByParentId.get(parentId) ?? []).map((n) => n.label);
}

describe('buildByTypeTree', () => {
  it('lists Studio-aligned sections under project root', async () => {
    const result = await scanProject(E2E);
    const model = buildByTypeTree(result);
    const underRoot = childLabels(model, ROOT_ID);
    for (const label of STUDIO_TOP_LEVEL) {
      expect(underRoot).toContain(label);
    }
    const diagIndex = underRoot.indexOf('Diagnostics');
    const deployIndex = underRoot.indexOf('Deployment');
    expect(deployIndex).toBeGreaterThan(-1);
    if (diagIndex >= 0) {
      expect(diagIndex).toBeGreaterThan(deployIndex);
    }
    expect(underRoot).toContain('Diagnostics');

    expect(model.childrenByParentId.get('section:security')?.length).toBeGreaterThan(0);
    expect(model.childrenByParentId.get('section:ui:messages')?.length).toBeGreaterThan(0);
    const nodes = indexTreeNodes(model);
    expect(nodes.get('section:ui:messages')?.contextValue).toBe('jmixMessagesSection');
    const bundleNode = [...nodes.values()].find((node) => node.kind === 'messageBundle');
    expect(bundleNode?.contextValue).toBe('jmixMessageBundle');
    expect(bundleNode?.logicalBundleId).toBeTruthy();
    expect(model.childrenByParentId.get('section:ui:menu')?.length).toBeGreaterThan(0);
    expect(model.childrenByParentId.get('section:data-model:entities')?.length).toBeGreaterThan(0);
  });

  it('splits diagnostics into Consistency and Parse & references', async () => {
    const result = await scanProject(E2E);
    const model = buildByTypeTree(result);
    const diagKids = childLabels(model, 'section:diagnostics');
    expect(diagKids).toEqual(expect.arrayContaining(['Consistency', 'Parse & references']));
  });

  it('shows Data Containers under view nodes', async () => {
    const result = await scanProject(E2E);
    const model = buildByTypeTree(result);
    const view = result.views.find((v) => v.viewId === 'Ticket.list');
    expect(view).toBeDefined();
    const containers = result.viewDataContainers.filter((dc) => dc.viewId === view!.viewId);
    expect(containers.length).toBeGreaterThan(0);
    const sectionId = `view:${view!.id}:containers`;
    const kids = model.childrenByParentId.get(sectionId) ?? [];
    expect(kids.length).toBe(containers.length);
    expect(kids.every((n) => n.label !== '(none)')).toBe(true);
    expect(kids.some((n) => n.kind === 'container')).toBe(true);
  });

  it('uses leaf collapsible none for role policy nodes', async () => {
    const result = await scanProject(E2E);
    const model = buildByTypeTree(result);
    const nodes = indexTreeNodes(model);
    const policy = [...nodes.values()].find(
      (n) => n.kind === 'rolePolicy' && n.location !== undefined,
    );
    expect(policy).toBeDefined();
    expect(treeCollapsibleState(policy!, model)).toBe('none');
  });
});