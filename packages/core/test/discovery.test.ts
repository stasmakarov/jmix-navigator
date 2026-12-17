import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SCHEMA_VERSION, scanProject } from '../src/index.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

describe('scanProject discovery', () => {
  it('detects single-module Jmix 3.0.2 (Groovy DSL)', async () => {
    const root = path.join(FIXTURES, 'single-module-groovy');
    const result = await scanProject(root);

    expect(result.schemaVersion).toBe(SCHEMA_VERSION);
    expect(result.jmix.isJmixProject).toBe(true);
    expect(result.jmix.jmixVersion).toBe('3.0.2');
    expect(result.jmix.provenance.length).toBeGreaterThan(0);
    expect(result.jmix.provenance[0].file).toMatch(/^build\.gradle$/);
    expect(result.jmix.provenance[0].line).toBeGreaterThan(0);

    expect(result.modules).toHaveLength(1);
    expect(result.modules[0].name).toBe('root');
    expect(result.modules[0].discoveredFiles.javaFiles).toEqual([
      'src/main/java/com/example/entity/Order.java',
    ]);
    expect(result.modules[0].discoveredFiles.viewXmlFiles).toEqual([
      'src/main/resources/com/example/view/order-list-view.xml',
    ]);
    expect(result.modules[0].discoveredFiles.messageBundles).toEqual([
      'src/main/resources/messages.properties',
    ]);
  });

  it('records missing external includeBuild in gaps and discovers composite modules', async () => {
    const root = path.join(FIXTURES, 'composite-include-build');
    const result = await scanProject(root);

    expect(result.jmix.isJmixProject).toBe(true);
    const gapKinds = result.gaps.map((g) => g.kind);
    expect(gapKinds).toContain('include-build-missing');

    const externalGap = result.gaps.find((g) => g.path?.includes('external-lib'));
    expect(externalGap).toBeDefined();
    expect(externalGap?.message).toMatch(/does not exist|outside/i);

    const moduleNames = result.modules.map((m) => m.name).sort();
    expect(moduleNames).toContain('app');
    expect(moduleNames).toContain('domus-admin-admin-core');
    expect(moduleNames).toContain('domus-admin-admin-ui');
    expect(
      result.modules.find((m) => m.name === 'domus-admin-admin-core')?.discoveredFiles
        .javaFiles,
    ).toEqual(['domus-admin/admin-core/src/main/java/com/domus/Core.java']);
  });

  it('discovers multi-module include (Kotlin DSL + libs.versions.toml)', async () => {
    const root = path.join(FIXTURES, 'multi-module-kotlin');
    const result = await scanProject(root);

    expect(result.jmix.isJmixProject).toBe(true);
    expect(result.jmix.jmixVersion).toBe('3.1.0');

    const names = result.modules.map((m) => m.name).sort();
    expect(names).toEqual(['core', 'web']);
    expect(
      result.modules.find((m) => m.name === 'core')?.discoveredFiles.javaFiles,
    ).toEqual(['core/src/main/java/com/mm/CoreEntity.java']);
  });

  it('returns isJmixProject false for non-Jmix directory', async () => {
    const root = path.join(FIXTURES, 'non-jmix');
    const result = await scanProject(root);

    expect(result.jmix.isJmixProject).toBe(false);
    expect(result.jmix.jmixVersion).toBeUndefined();
    expect(result.jmix.provenance).toEqual([]);
  });
});