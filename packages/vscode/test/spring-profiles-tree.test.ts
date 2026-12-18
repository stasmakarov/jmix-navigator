import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSpringConfigIndex, scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import {
  buildSpringProfilesSection,
  profileGroupMembers,
  profilesSectionId,
} from '../src/spring-config/build-profiles-tree.js';
import { ROOT_ID } from '../src/tree/build-tree-model.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures',
);

describe('buildSpringProfilesSection', () => {
  it('builds module → profile → documents and beans from spring-config-mini', async () => {
    const root = path.join(FIXTURES, 'spring-config-mini');
    const scan = await scanProject(root);
    const index = await buildSpringConfigIndex(scan);
    const childrenByParentId = new Map();
    const section = buildSpringProfilesSection(index, childrenByParentId, ROOT_ID);
    expect(section?.id).toBe(profilesSectionId());
    const modules = childrenByParentId.get(profilesSectionId()) ?? [];
    expect(modules.length).toBeGreaterThanOrEqual(1);
    const moduleId = modules[0]!.id;
    const profiles = childrenByParentId.get(moduleId) ?? [];
    const names = profiles.map((p: { label: string }) => p.label);
    expect(names).toEqual(expect.arrayContaining(['dev', 'prod', 'test']));

    const devId = profiles.find((p: { label: string }) => p.label === 'dev')?.id;
    expect(devId).toBeDefined();
    const devChildren = childrenByParentId.get(devId!) ?? [];
    expect(devChildren.some((n: { label: string }) => n.label === 'Config documents')).toBe(true);
    expect(devChildren.some((n: { label: string }) => n.label === '@Profile beans')).toBe(true);
  });

  it('reads profile group members from base config', async () => {
    const root = path.join(FIXTURES, 'spring-config-mini');
    const scan = await scanProject(root);
    const index = await buildSpringConfigIndex(scan);
    const mod = index.modules[0]!;
    expect(profileGroupMembers(mod, 'local')).toEqual([]);
  });
});