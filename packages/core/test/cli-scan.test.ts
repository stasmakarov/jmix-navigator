import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SCHEMA_VERSION, formatScanSummary, scanProject } from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');

describe('formatScanSummary', () => {
  it('does not double-count view XML files in module XML totals', async () => {
    const root = path.join(FIXTURES, 'jmix-views-mini');
    const result = await scanProject(root);
    const core = result.modules.find((m) => m.name === 'core');
    expect(core).toBeDefined();
    const xmlResources = core!.discoveredFiles.xmlResources.length;
    const viewXml = core!.discoveredFiles.viewXmlFiles.length;
    expect(viewXml).toBeGreaterThan(0);
    expect(xmlResources).toBeGreaterThanOrEqual(viewXml);

    const summary = formatScanSummary(result, 1);
    expect(summary).toContain(`XML: ${xmlResources} (views: ${viewXml}, liquibase:`);
    expect(summary).not.toContain(`XML: ${xmlResources + viewXml}`);
  });

  it('summarizes jmix-composite-e2e fixture', async () => {
    const started = performance.now();
    const result = await scanProject(E2E_ROOT);
    const summary = formatScanSummary(result, performance.now() - started);

    expect(summary).toContain(`Project: ${E2E_ROOT}`);
    expect(summary).toContain(`Schema version: ${SCHEMA_VERSION}`);
    expect(summary).toContain('Jmix detected: yes');
    expect(summary).toContain('Jmix version: 3.0.2');
    expect(summary).toContain('Gradle modules:');
    expect(summary).toContain('app-admin-root');
    expect(summary).toContain('Entities: 8 (JPA: 6, DTO: 1, Embeddable: 0, MappedSuperclass: 1)');
    expect(summary).toContain('Consistency diagnostics:');
    expect(summary).toContain('Gaps:');
    expect(summary).toMatch(/\[include-build-missing\]/);
    expect(summary).toMatch(/\[parse-error\]/);
    expect(summary).toContain('Unresolved:');
    expect(result.entities.length).toBe(8);
  });
});