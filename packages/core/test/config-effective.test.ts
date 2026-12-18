import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  EffectiveConfigError,
  evaluateProfileExpression,
  parseApplicationPropertiesFile,
  parseApplicationYamlFile,
  resolveEffectiveConfig,
  scanProject,
} from '../src/index.js';

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const MINI = path.join(FIXTURES, 'spring-config-mini');
const MULTI = path.join(FIXTURES, 'spring-config-multi');

describe('Spring config parsing', () => {
  it('parses properties multi-document separators', () => {
    const content = `# base
app.a=1
#---
app.b=2
`;
    const docs = parseApplicationPropertiesFile({
      content,
      repoRelativePath: 'src/main/resources/application.properties',
      location: 'src/main/resources',
      ignored: false,
    });
    expect(docs).toHaveLength(2);
    expect(docs[0]!.properties.map((p) => p.key)).toEqual(['app.a']);
    expect(docs[1]!.properties.map((p) => p.key)).toEqual(['app.b']);
    expect(docs[1]!.ordinal).toBe(1);
  });

  it('parses YAML multi-document on-profile', () => {
    const content = `spring:
  application:
    name: base
---
spring:
  config:
    activate:
      on-profile: dev
app:
  flag: yes
`;
    const docs = parseApplicationYamlFile({
      content,
      repoRelativePath: 'src/main/resources/application.yml',
      location: 'src/main/resources',
      ignored: false,
    });
    expect(docs.length).toBeGreaterThanOrEqual(2);
    const devDoc = docs.find((d) => d.onProfile === 'dev');
    expect(devDoc?.properties.some((p) => p.key === 'app.flag')).toBe(true);
  });

  it('marks duplicate keys within one document', () => {
    const docs = parseApplicationPropertiesFile({
      content: 'dup=1\ndup=2\n',
      repoRelativePath: 'application.properties',
      location: 'src/main/resources',
      ignored: false,
    });
    const dups = docs[0]!.properties.filter((p) => p.duplicateOfKey);
    expect(dups).toHaveLength(1);
  });
});

describe('profile expressions', () => {
  it('evaluates negation, conjunction, and disjunction', () => {
    const dev = new Set(['dev']);
    expect(evaluateProfileExpression('dev', dev)).toBe('true');
    expect(evaluateProfileExpression('!prod', dev)).toBe('true');
    expect(evaluateProfileExpression('dev & prod', dev)).toBe('false');
    expect(evaluateProfileExpression('dev | prod', dev)).toBe('true');
    expect(evaluateProfileExpression('dev & !prod', dev)).toBe('true');
  });
});

describe('resolveEffectiveConfig', () => {
  it('treats explicit empty profiles as base layer only', async () => {
    const scan = await scanProject(MINI);
    const baseOnly = await resolveEffectiveConfig(scan, {
      workspaceRoot: MINI,
      profiles: [],
    });
    const withDev = await resolveEffectiveConfig(scan, {
      workspaceRoot: MINI,
      profiles: ['dev'],
    });
    const baseGreeting = baseOnly.properties.find((p) => p.key === 'app.greeting');
    const devGreeting = withDev.properties.find((p) => p.key === 'app.greeting');
    expect(baseGreeting?.display.text).not.toBe(devGreeting?.display.text);
  });

  it('resolves override chains and ordered profiles', async () => {
    const scan = await scanProject(MINI);
    const result = await resolveEffectiveConfig(scan, {
      workspaceRoot: MINI,
      profiles: ['dev'],
    });
    expect(result.mode).toBe('staticPreview');
    const greeting = result.properties.find((p) => p.key === 'app.greeting');
    expect(greeting?.display.text).toBe('hello-dev');
    expect(greeting?.overrideChain.length).toBeGreaterThan(1);
  });

  it('expands spring.profiles.group', async () => {
    const scan = await scanProject(MINI);
    const result = await resolveEffectiveConfig(scan, {
      workspaceRoot: MINI,
      profiles: ['dev-with-local'],
    });
    expect(result.expandedProfiles).toEqual(
      expect.arrayContaining(['dev-with-local', 'dev', 'local']),
    );
  });

  it('masks prod secrets with default sensitiveProfiles policy', async () => {
    const scan = await scanProject(MINI);
    const result = await resolveEffectiveConfig(scan, {
      workspaceRoot: MINI,
      profiles: ['prod'],
      maskSecrets: true,
    });
    const prodPass = result.properties.find((p) => p.key === 'app.prod.password');
    expect(prodPass?.display.state).toBe('masked');

    const devResult = await resolveEffectiveConfig(scan, {
      workspaceRoot: MINI,
      profiles: ['dev'],
      maskSecrets: true,
    });
    const devPass = devResult.properties.find((p) => p.key === 'app.dev.password');
    expect(devPass?.display.state).toBe('visible');
  });

  it('reports unresolved placeholders without resolving defaults', async () => {
    const scan = await scanProject(MINI);
    const result = await resolveEffectiveConfig(scan, {
      workspaceRoot: MINI,
      profiles: ['test'],
    });
    expect(
      result.unresolvedPlaceholders.some((u) => u.placeholder.includes('CUSTOM_GREETING')),
    ).toBe(true);
    const prop = result.properties.find((p) => p.key === 'app.placeholder');
    expect(prop?.display.state).toBe('reference');
    expect(prop?.display.text).toContain('${');
  });

  it('matches @Profile beans for active profiles', async () => {
    const scan = await scanProject(MINI);
    const dev = await resolveEffectiveConfig(scan, { workspaceRoot: MINI, profiles: ['dev'] });
    expect(dev.activeBeans.some((b) => b.fqn.endsWith('DevOnlyService'))).toBe(true);
    expect(dev.inactiveBeans.some((b) => b.methodName === 'prodOnlyBean')).toBe(true);

    const prod = await resolveEffectiveConfig(scan, { workspaceRoot: MINI, profiles: ['prod'] });
    expect(prod.activeBeans.some((b) => b.methodName === 'prodOnlyBean')).toBe(true);
  });

  it('requires module when profile exists in multiple modules', async () => {
    const scan = await scanProject(MULTI);
    await expect(
      resolveEffectiveConfig(scan, { workspaceRoot: MULTI, profile: 'dev' }),
    ).rejects.toMatchObject({ code: 'ambiguous_module' as EffectiveConfigError['code'] });
  });

  it('honors .cursorignore for config files', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-cfg-'));
    fs.cpSync(MINI, tmp, { recursive: true });
    fs.writeFileSync(path.join(tmp, '.cursorignore'), 'application-prod.properties\n');
    const scan = await scanProject(tmp);
    const result = await resolveEffectiveConfig(scan, {
      workspaceRoot: tmp,
      profiles: ['prod'],
    });
    expect(result.unknownSources.some((s) => s.includes('cursorignore'))).toBe(true);
    // The ignored prod file is the winner for its keys: report unknown, never fall back
    // to a lower layer and never expose the excluded content.
    const ignoredWinner = result.properties.find((p) => p.key === 'app.prod.password');
    expect(ignoredWinner?.display.state).toBe('unknown');
    expect(ignoredWinner?.winner).toBeNull();
    expect(JSON.stringify(result)).not.toContain('prod-secret');
    const greeting = result.properties.find((p) => p.key === 'app.greeting');
    expect(greeting?.display.state).toBe('unknown');
    expect(JSON.stringify(result)).not.toContain('hello-prod');
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});