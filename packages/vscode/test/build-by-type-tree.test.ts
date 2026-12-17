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

function childLabels(model: ReturnType<typeof buildByTypeTree>, parentId: string): string[] {
  return (model.childrenByParentId.get(parentId) ?? []).map((n) => n.label);
}

describe('buildByTypeTree', () => {
  it('lists domain sections including Roles, Liquibase, Messages, Menu', async () => {
    const result = await scanProject(E2E);
    const model = buildByTypeTree(result);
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
        'Diagnostics',
      ]),
    );

    expect(model.childrenByParentId.get('section:roles')?.length).toBeGreaterThan(0);
    expect(model.childrenByParentId.get('section:liquibase')?.length).toBeGreaterThan(0);
    expect(model.childrenByParentId.get('section:messages')?.length).toBeGreaterThan(0);
    expect(model.childrenByParentId.get('section:menu')?.length).toBeGreaterThan(0);
  });

  it('splits diagnostics into Consistency and Parse & references', async () => {
    const result = await scanProject(E2E);
    const model = buildByTypeTree(result);
    const diagKids = childLabels(model, 'section:diagnostics');
    expect(diagKids).toEqual(expect.arrayContaining(['Consistency', 'Parse & references']));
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