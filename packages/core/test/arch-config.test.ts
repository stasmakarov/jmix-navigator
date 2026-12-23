import fs from 'node:fs';
import os from 'node:os';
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

  it('does not flag package overlap when context modules lists are disjoint', () => {
    const parsed = parseArchConfigYaml(
      `
schemaVersion: 1
modules:
  core-a:
    root: mm3-addon/addon-core
    layer: core
  core-b:
    root: mm3-app-primary/app-core
    layer: core
contexts:
  a:
    modules: [core-a]
    packages: [com.acme.orders.**]
  b:
    modules: [core-b]
    packages: [com.acme.orders.line.**]
rules: {}
`,
      { configPath: 'jmix-navigator.yml' },
    );
    expect(parsed.diagnostics.some((d) => d.code === 'context-package-overlap')).toBe(false);
  });

  it('reports duplicate module roots and normalizes trailing slashes on root', async () => {
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const duplicateYaml = `
schemaVersion: 1
modules:
  first:
    root: app-secondary
    layer: app
  second:
    root: app-secondary/
    layer: app
contexts: {}
rules: {}
`;
    const dup = parseArchConfigYaml(duplicateYaml, { moduleMap, workspaceRoot: MM3A_ROOT });
    expect(dup.diagnostics.filter((d) => d.code === 'duplicate-module-root')).toHaveLength(2);
    expect(dup.config?.modules.first?.root).toBe('app-secondary');
    expect(dup.config?.modules.second?.root).toBe('app-secondary');
  });

  it('respects .cursorignore for docs paths', () => {
    const ignoreDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-arch-cursorignore-'));
    try {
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
    } finally {
      fs.rmSync(ignoreDir, { recursive: true, force: true });
    }
  });

  it('reports missing jmix-navigator.yml without config-outside-workspace', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-arch-missing-config-'));
    try {
      const parsed = readArchConfigFromWorkspace(emptyDir);
      expect(parsed.config).toBeUndefined();
      expect(parsed.diagnostics.some((d) => d.code === 'missing-required-field')).toBe(true);
      expect(parsed.diagnostics.some((d) => d.code === 'config-outside-workspace')).toBe(false);
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('rejects jmix-navigator.yml that symlinks outside the workspace', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-arch-symlink-'));
    try {
      const workspace = path.join(base, 'workspace');
      const outside = path.join(base, 'outside');
      fs.mkdirSync(workspace);
      fs.mkdirSync(outside);
      fs.writeFileSync(
        path.join(outside, 'jmix-navigator.yml'),
        'schemaVersion: 1\nmodules: {}\ncontexts: {}\nrules: {}\n',
      );
      fs.symlinkSync(
        path.join(outside, 'jmix-navigator.yml'),
        path.join(workspace, 'jmix-navigator.yml'),
      );

      const parsed = readArchConfigFromWorkspace(workspace);
      expect(parsed.config).toBeUndefined();
      expect(parsed.diagnostics.some((d) => d.code === 'config-outside-workspace')).toBe(true);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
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