import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  analyzeModuleMap,
  buildOwnershipIndex,
  generateArchConfigDraft,
  parseArchConfigYaml,
  readArchConfigFromWorkspace,
  resolveContextConfigPrecedence,
  scanProject,
  TECHNICAL_PACKAGE_SEGMENTS,
  type ParsedArchConfig,
} from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const MM3A_ROOT = path.join(FIXTURES, 'jmix-multimodule-3a');

function assertPosixRepoRelative(file: string) {
  expect(file).not.toMatch(/\\/);
  expect(path.isAbsolute(file)).toBe(false);
  expect(file).not.toMatch(/^\//);
}

function assertDiagnosticsPosix(diags: ParsedArchConfig['diagnostics']) {
  for (const d of diags) {
    assertPosixRepoRelative(d.file);
    if (d.message.match(/[A-Za-z]:\\/)) {
      expect.fail(`diagnostic message must not contain absolute Windows paths: ${d.message}`);
    }
  }
}

describe('jmix-navigator.yml — parse & validate', () => {
  it('parses valid config on jmix-multimodule-3a with moduleMap', async () => {
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const parsed = readArchConfigFromWorkspace(MM3A_ROOT, { moduleMap });
    assertDiagnosticsPosix(parsed.diagnostics);
    expect(parsed.config?.schemaVersion).toBe(1);
    expect(parsed.config?.preset).toBe('jmix-core-flowui-v1');
    expect(Object.keys(parsed.config?.modules ?? {})).toContain('addon-core');
    expect(parsed.diagnostics.filter((d) => d.code === 'unknown-module-root')).toHaveLength(0);
  });

  it('rejects invalid schemaVersion', () => {
    const parsed = parseArchConfigYaml('schemaVersion: 2\nmodules: {}\ncontexts: {}\nrules: {}', {
      configPath: 'jmix-navigator.yml',
    });
    expect(parsed.config).toBeUndefined();
    expect(parsed.diagnostics.some((d) => d.code === 'invalid-schema-version')).toBe(true);
  });

  it('rejects path traversal in module root and docs', async () => {
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const yaml = `
schemaVersion: 1
modules:
  bad:
    root: ../escape
    layer: core
contexts:
  x:
    docs:
      - ../../outside.md
rules: {}
`;
    const parsed = parseArchConfigYaml(yaml, { moduleMap, workspaceRoot: MM3A_ROOT });
    expect(parsed.diagnostics.some((d) => d.code === 'invalid-module-root')).toBe(true);
    expect(parsed.diagnostics.some((d) => d.code === 'invalid-docs-path')).toBe(true);
  });

  it('rejects invalid package globs and missing suppression reason', () => {
    const parsed = parseArchConfigYaml(
      `
schemaVersion: 1
modules:
  m:
    root: mm3-addon/addon-core
    layer: core
contexts:
  c:
    packages:
      - com.acme.*/orders
      - not/a/package
rules:
  suppressions:
    - rule: BP-01
      scope: com.foo
`,
      { configPath: 'jmix-navigator.yml' },
    );
    expect(parsed.diagnostics.some((d) => d.code === 'invalid-package-glob')).toBe(true);
    expect(parsed.diagnostics.some((d) => d.code === 'invalid-suppression')).toBe(true);
  });

  it('detects overlapping context package globs at parse time', () => {
    const parsed = parseArchConfigYaml(
      `
schemaVersion: 1
modules: {}
contexts:
  a:
    packages: [com.acme.orders.**]
  b:
    packages: [com.acme.orders.line.**]
rules: {}
`,
      { configPath: 'jmix-navigator.yml' },
    );
    expect(parsed.diagnostics.some((d) => d.code === 'context-package-overlap')).toBe(true);
  });

  it('respects .cursorignore for docs paths', async () => {
    const ignoreDir = path.join(FIXTURES, 'arch-config-cursorignore');
    fs.mkdirSync(ignoreDir, { recursive: true });
    fs.writeFileSync(path.join(ignoreDir, '.cursorignore'), 'secret-docs/\n');
    fs.mkdirSync(path.join(ignoreDir, 'secret-docs'), { recursive: true });
    const yaml = `
schemaVersion: 1
modules: {}
contexts:
  c:
    docs: [secret-docs/hidden.md]
rules: {}
`;
    const parsed = parseArchConfigYaml(yaml, {
      workspaceRoot: ignoreDir,
      respectCursorIgnore: true,
    });
    expect(parsed.diagnostics.some((d) => d.code === 'cursorignore-docs-path')).toBe(true);
  });

  it('resolveContextConfigPrecedence prefers jmix-navigator.yml and emits migration preview', async () => {
    const parsed = readArchConfigFromWorkspace(MM3A_ROOT);
    const precedence = resolveContextConfigPrecedence(parsed, {
      Orders: ['com.acme.orders'],
    });
    expect(precedence.authoritative).toBe('jmix-navigator.yml');
    expect(precedence.effectiveFeatureGroups).toEqual({});
    expect(precedence.diagnostics[0]?.code).toBe('legacy-feature-groups-ignored');
    expect(precedence.migrationPreviewYaml).toMatch(/contexts:/);
    expect(precedence.migrationPreviewYaml).toMatch(/com\.acme\.orders\.\*\*/);
  });
});

describe('ownership index — no last-one-wins', () => {
  it('records ambiguity when a node matches multiple contexts', async () => {
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const model = await scanProject(MM3A_ROOT);
    const yaml = `
schemaVersion: 1
modules:
  addon-core:
    root: mm3-addon/addon-core
    layer: core
contexts:
  ctx-a:
    packages: [com.mm3a.addon.**]
  ctx-b:
    packages: [com.mm3a.addon.entity.**]
rules: {}
`;
    const parsed = parseArchConfigYaml(yaml, { moduleMap, workspaceRoot: MM3A_ROOT });
    expect(parsed.config).toBeDefined();
    const index = buildOwnershipIndex(model, moduleMap, parsed.config!);
    const entity = model.entities.find((e) => e.fqn.includes('BaseParty'));
    expect(entity).toBeTruthy();
    const amb = index.ambiguous.find((a) => a.node.nodeId === entity!.id);
    expect(amb).toBeDefined();
    expect(amb!.contextIds.length).toBeGreaterThanOrEqual(2);
    expect(index.contextOwner[entity!.id]).toBeUndefined();
  });
});

describe('generateArchConfigDraft — jmix-multimodule-3a', () => {
  it('excludes technical package segments as contexts and round-trips through parser', async () => {
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const model = await scanProject(MM3A_ROOT);
    const draft = generateArchConfigDraft({
      workspaceRoot: MM3A_ROOT,
      moduleMap,
      model,
    });

    expect(draft.inferred).toBe(true);
    for (const seg of ['entity', 'view', 'common', 'service'] as const) {
      expect(Object.keys(draft.config.contexts)).not.toContain(seg);
      expect(draft.yaml).not.toMatch(new RegExp(`^\\s+${seg}:`, 'm'));
    }
    for (const name of TECHNICAL_PACKAGE_SEGMENTS) {
      expect(Object.keys(draft.config.contexts)).not.toContain(name);
    }

    const reparsed = parseArchConfigYaml(draft.yaml, {
      workspaceRoot: MM3A_ROOT,
      moduleMap,
    });
    expect(reparsed.config?.schemaVersion).toBe(1);
    expect(reparsed.config?.modules).toBeDefined();
    assertDiagnosticsPosix(reparsed.diagnostics);
    for (const id of Object.keys(reparsed.config?.modules ?? {})) {
      const root = reparsed.config!.modules[id]!.root;
      assertPosixRepoRelative(root === '.' ? 'build.gradle' : root);
    }
  });
});