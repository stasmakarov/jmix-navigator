import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { CLI_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';
import { buildSummaryData } from '../src/summary/build-summary-data.js';
import { runCli } from '../src/run-cli.js';
import { computeModelRevision, SCHEMA_VERSION, scanProject } from '@jmix-navigator/core';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_BIN = path.join(PKG_ROOT, 'dist/cli.js');
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const E2E_ROOT = path.join(CORE_FIXTURES, 'jmix-composite-e2e');

function captureIo(cwd: string) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const io = {
    stdout: (text: string) => stdout.push(text),
    stderr: (text: string) => stderr.push(text),
    cwd: () => cwd,
  };
  return {
    io,
    stdout: () => stdout.join(''),
    stderr: () => stderr.join(''),
  };
}

describe('runCli', () => {
  it('prints usage on stderr and exits 0 for --help', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(['--help'], io);
    expect(code).toBe(0);
    expect(stderr()).toContain('jmix-navigator');
    expect(stderr()).toContain('summary');
  });

  it('exits 2 when the command is missing', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli([], io);
    expect(code).toBe(2);
    expect(stderr()).toContain('missing required <command>');
  });

  it('exits 2 for unknown commands', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(['find', 'foo'], io);
    expect(code).toBe(2);
    expect(stderr()).toContain('unknown command');
  });

  it('exits 3 when workspace root does not exist', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', '/no/such/root-xyz', 'summary'], io);
    expect(code).toBe(3);
    expect(stderr()).toContain('does not exist');
  });

  it('emits a JSON envelope for summary --json', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, '--json', 'summary'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as Record<string, unknown>;
    expect(envelope.schemaVersion).toBe(CLI_ENVELOPE_SCHEMA_VERSION);
    expect(envelope.coreSchemaVersion).toBe(SCHEMA_VERSION);
    expect(envelope.command).toBe('summary');
    expect(envelope.snapshotSource).toBe('disk');
    expect(envelope.workspaceRoot).toBe(path.resolve(E2E_ROOT));
    expect(envelope.truncated).toBe(false);
    expect(envelope.ok).toBe(true);
    expect(envelope.error).toBeNull();
    expect(typeof envelope.modelRevision).toBe('string');
    expect(envelope.data).toBeTruthy();
  });

  it('summary counts match a direct scanProject on jmix-composite-e2e', async () => {
    const started = performance.now();
    const scan = await scanProject(E2E_ROOT);
    const expected = buildSummaryData(scan, performance.now() - started);

    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, '--json', 'summary'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as { data: typeof expected; modelRevision: string };
    expect(envelope.data.counts).toEqual(expected.counts);
    expect(envelope.data.scanIssues).toEqual(expected.scanIssues);
    expect(envelope.data.diagnostics).toEqual(expected.diagnostics);
    expect(envelope.modelRevision).toBe(computeModelRevision(scan));
  });

  it('modelRevision stays stable across two CLI summary runs', async () => {
    const { io: io1, stdout: out1 } = captureIo(E2E_ROOT);
    const { io: io2, stdout: out2 } = captureIo(E2E_ROOT);
    await runCli(['--root', E2E_ROOT, '--json', 'summary'], io1);
    await runCli(['--root', E2E_ROOT, '--json', 'summary'], io2);
    const first = JSON.parse(out1()) as { modelRevision: string };
    const second = JSON.parse(out2()) as { modelRevision: string };
    expect(first.modelRevision).toBe(second.modelRevision);
  });

  it('truncates text output when --max-chars is set', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, '--max-chars', '80', 'summary'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out).toContain('output truncated');
  });

  it('accepts summary --json', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['summary', '--json'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as { ok: boolean; command: string };
    expect(envelope.command).toBe('summary');
    expect(envelope.ok).toBe(true);
  });

  it('accepts summary --root <fixture> --md', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['summary', '--root', E2E_ROOT, '--md'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('# Jmix Navigator summary');
    expect(out).toContain('jmix-composite-e2e');
  });

  it('accepts summary --max-chars 80', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['summary', '--root', E2E_ROOT, '--max-chars', '80'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out).toContain('output truncated');
  });
});

describe('jmix-navigator binary', () => {
  it('runs from dist after build with --json summary', () => {
    const run = spawnSync(process.execPath, [CLI_BIN, '--root', E2E_ROOT, '--json', 'summary'], {
      encoding: 'utf8',
    });
    expect(run.status).toBe(0);
    expect(run.stderr).toBe('');
    const parsed = JSON.parse(run.stdout) as { command: string; ok: boolean };
    expect(parsed.command).toBe('summary');
    expect(parsed.ok).toBe(true);
  });
});