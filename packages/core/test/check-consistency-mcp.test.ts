import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildCheckConsistency,
  buildCheckData,
  listMissingTranslations,
  listUnresolvedReferences,
  parseDiagnosticRuleFilter,
  scanProject,
} from '../src/index.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);
const PROPS_MINI = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-project-props-mini',
);
const PARITY_MINI = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-messages-parity-mini',
);

describe('check consistency (MCP / CLI parity)', () => {
  it('matches CLI check violation and unknown counts', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ruleFilter = parseDiagnosticRuleFilter([]);
    const cli = buildCheckData(scan, { workspaceRoot: E2E_ROOT, ruleFilter });
    const mcp = buildCheckConsistency(scan, {
      workspaceRoot: E2E_ROOT,
      ruleFilter,
    });
    expect(mcp.summary.violations).toBe(cli.diagnostics.violations.length);
    expect(mcp.summary.unknown).toBe(cli.diagnostics.unknown.length);
    expect(mcp.findings.length).toBe(
      cli.diagnostics.violations.length + cli.diagnostics.unknown.length,
    );
  });

  it('filters by rule id', async () => {
    const scan = await scanProject(E2E_ROOT);
    const mcp = buildCheckConsistency(scan, {
      workspaceRoot: E2E_ROOT,
      ruleFilter: parseDiagnosticRuleFilter(['missing-message-key']),
    });
    expect(mcp.findings.every((f) => f.ruleId === 'missing-message-key')).toBe(true);
  });
});

describe('list unresolved', () => {
  it('returns sorted unresolved references from e2e', async () => {
    const scan = await scanProject(E2E_ROOT);
    const { items } = listUnresolvedReferences(scan, { workspaceRoot: E2E_ROOT });
    expect(items.length).toBeGreaterThan(0);
    const files = items.map((i) => i.source.file);
    expect([...files].sort((a, b) => a.localeCompare(b))).toEqual(files);
  });
});

describe('list missing translations', () => {
  it('reports missing and empty locales', async () => {
    const scan = await scanProject(PROPS_MINI);
    const { items } = listMissingTranslations(scan, {
      workspaceRoot: PROPS_MINI,
      locales: ['en', 'ru'],
    });
    const emptyRu = items.find((r) => r.key === 'app.title' && r.locale === 'ru');
    expect(emptyRu?.status).toBe('empty');
    const missingSoloRu = items.find((r) => r.key === 'solo.en' && r.locale === 'ru');
    expect(missingSoloRu?.status).toBe('missing');
    expect(missingSoloRu?.fallback.inDefaultBundle).toBe(false);
  });

  it('returns zero rows when en and ru share the same key set', async () => {
    const scan = await scanProject(PARITY_MINI);
    const { items } = listMissingTranslations(scan, {
      workspaceRoot: PARITY_MINI,
      locales: ['en', 'ru'],
    });
    expect(items).toHaveLength(0);
  });

  it('does not treat default messages.properties as a missing-translation target locale', async () => {
    const scan = await scanProject(PARITY_MINI);
    expect(scan.messageBundles.some((b) => b.locale === '')).toBe(true);
    const { items } = listMissingTranslations(scan, {
      workspaceRoot: PARITY_MINI,
    });
    expect(items.filter((r) => r.locale === '')).toHaveLength(0);
    expect(items).toHaveLength(0);
  });

  it('does not treat translated keys as missing across locale bundle files (e2e)', async () => {
    const scan = await scanProject(E2E_ROOT);
    const { items } = listMissingTranslations(scan, {
      workspaceRoot: E2E_ROOT,
      locales: ['', 'ru'],
    });
    const enEntryCount = scan.messageEntries.filter(
      (e) => e.file.includes('e2e/common/messages') && !e.file.includes('_ru'),
    ).length;
    expect(items.length).toBeLessThan(enEntryCount * 2);
    expect(items.length).toBeGreaterThan(0);
  });

  it('omits empty rows when includeEmpty is false', async () => {
    const scan = await scanProject(PROPS_MINI);
    const all = listMissingTranslations(scan, {
      workspaceRoot: PROPS_MINI,
      locales: ['en', 'ru'],
      includeEmpty: true,
    });
    const noEmpty = listMissingTranslations(scan, {
      workspaceRoot: PROPS_MINI,
      locales: ['en', 'ru'],
      includeEmpty: false,
    });
    expect(noEmpty.items.length).toBeLessThan(all.items.length);
    expect(noEmpty.items.every((r) => r.status === 'missing')).toBe(true);
  });
});