import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { SCHEMA_VERSION, scanProject } from '../src/index.js';
import { formatScanSummary } from '../src/cli/format-scan-summary.js';
import { runScanCli } from '../src/cli/scan.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');
const SCAN_CLI = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../dist/cli/scan.js',
);

function captureIo(cwd: string) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      stdout: (text: string) => stdout.push(text),
      stderr: (text: string) => stderr.push(text),
      cwd: () => cwd,
    },
    stdout: () => stdout.join(''),
    stderr: () => stderr.join(''),
  };
}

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

describe('runScanCli', () => {
  const fixturesParent = path.dirname(E2E_ROOT);

  it('prints human-readable output', async () => {
    const rel = path.relative(fixturesParent, E2E_ROOT);
    const { io, stdout } = captureIo(fixturesParent);
    const code = await runScanCli([rel], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('Jmix detected: yes');
    expect(out).toContain('Facts:');
    expect(out).not.toMatch(/^\{/m);
  });

  it('prints valid JSON with --json', async () => {
    const rel = path.relative(fixturesParent, E2E_ROOT);
    const { io, stdout, stderr } = captureIo(fixturesParent);
    const code = await runScanCli([rel, '--json'], io);
    expect(code).toBe(0);
    expect(stderr()).toBe('');
    const parsed = JSON.parse(stdout()) as { schemaVersion: string };
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('exits 1 for missing path argument', async () => {
    const { io, stderr } = captureIo(fixturesParent);
    const code = await runScanCli([], io);
    expect(code).toBe(1);
    expect(stderr()).toContain('missing required <path>');
  });

  it('exits 1 for non-existent path', async () => {
    const { io, stderr } = captureIo(fixturesParent);
    const code = await runScanCli(['does-not-exist-xyz'], io);
    expect(code).toBe(1);
    expect(stderr()).toContain('does not exist');
  });
});

describe('scan CLI binary', () => {
  it('runs from dist after build with --json', () => {
    const run = spawnSync(process.execPath, [SCAN_CLI, E2E_ROOT, '--json'], {
      encoding: 'utf8',
    });
    expect(run.status).toBe(0);
    expect(run.stderr).toBe('');
    const parsed = JSON.parse(run.stdout) as { schemaVersion: string; entities: unknown[] };
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.entities.length).toBeGreaterThan(0);
  });

  it('returns exit code 1 for invalid path', () => {
    const run = spawnSync(process.execPath, [SCAN_CLI, '/no/such/project-root'], {
      encoding: 'utf8',
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('does not exist');
  });
});