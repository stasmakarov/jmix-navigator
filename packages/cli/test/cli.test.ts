import { spawnSync } from 'node:child_process';
import fs, { closeSync, openSync, readFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { CLI_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';
import { buildSummaryData } from '../src/summary/build-summary-data.js';
import { runScanCommand } from '../src/commands/scan.js';
import { runCli } from '../src/run-cli.js';
import {
  computeModelRevision,
  entityNodeId,
  formatEntityContextMarkdown,
  formatViewContextMarkdown,
  SCHEMA_VERSION,
  scanProject,
  viewNodeId,
} from '@jmix-navigator/core';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI_BIN = path.join(PKG_ROOT, 'dist/cli.js');
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const E2E_ROOT = path.join(CORE_FIXTURES, 'jmix-composite-e2e');
/** Capture child stdout via a temp file (macOS CI truncates pipe reads at 8 KiB). */
function spawnCliCaptured(argv: string[]) {
  const stdoutPath = path.join(
    os.tmpdir(),
    `jmix-cli-stdout-${process.pid}-${Date.now()}.txt`,
  );
  const stderrPath = path.join(
    os.tmpdir(),
    `jmix-cli-stderr-${process.pid}-${Date.now()}.txt`,
  );
  const outFd = openSync(stdoutPath, 'w');
  const errFd = openSync(stderrPath, 'w');
  try {
    const run = spawnSync(process.execPath, [CLI_BIN, ...argv], {
      stdio: ['ignore', outFd, errFd],
    });
    closeSync(outFd);
    closeSync(errFd);
    const stdout = readFileSync(stdoutPath, 'utf8');
    const stderr = readFileSync(stderrPath, 'utf8');
    return { ...run, stdout, stderr };
  } finally {
    try {
      unlinkSync(stdoutPath);
    } catch {
      /* ignore */
    }
    try {
      unlinkSync(stderrPath);
    } catch {
      /* ignore */
    }
  }
}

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
    const code = await runCli(['nope-cmd', 'foo'], io);
    expect(code).toBe(2);
    expect(stderr()).toContain('unknown command');
  });

  it('find exits 2 when query is missing', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, 'find'], io);
    expect(code).toBe(2);
    expect(stderr()).toContain('non-empty query');
  });

  it('find exits 2 for unknown kind', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, 'find', 'x', '--kind', 'wizard'], io);
    expect(code).toBe(2);
    expect(stderr()).toContain('unknown kind');
  });

  it('find entity by FQN via JSON envelope', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(
      ['--root', E2E_ROOT, '--json', 'find', 'com.e2e.common.entity.Asset', '--kind', 'entity'],
      io,
    );
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      command: string;
      ok: boolean;
      truncated: boolean;
      data: {
        query: string;
        matchCount: number;
        matches: Array<{ kind: string; provenance: { file: string } }>;
      };
    };
    expect(envelope.command).toBe('find');
    expect(envelope.ok).toBe(true);
    expect(envelope.data.query).toBe('com.e2e.common.entity.Asset');
    expect(envelope.data.matchCount).toBe(1);
    expect(envelope.data.matches[0]?.kind).toBe('entity');
    expect(envelope.data.matches[0]?.provenance.file).toContain('Asset.java');
  });

  it('find reports ambiguous short names in jmix-entities-mini', async () => {
    const miniRoot = path.join(CORE_FIXTURES, 'jmix-entities-mini');
    const { io, stdout } = captureIo(miniRoot);
    const code = await runCli(['--root', miniRoot, '--json', 'find', 'fixt_Dup'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      data: { matchCount: number; matches: Array<{ resolution: string }> };
    };
    expect(envelope.data.matchCount).toBe(2);
    expect(envelope.data.matches.every((m) => m.resolution === 'ambiguous')).toBe(true);
  });

  it('find --limit sets truncated on the envelope', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(
      ['--root', E2E_ROOT, '--json', 'find', 'e', '--limit', '2'],
      io,
    );
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      truncated: boolean;
      data: { matchCount: number; matches: unknown[] };
    };
    expect(envelope.data.matchCount).toBeGreaterThan(2);
    expect(envelope.data.matches).toHaveLength(2);
    expect(envelope.truncated).toBe(true);
  });

  it('find --exact is case-sensitive whole-field match', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const loose = await runCli(
      ['--root', E2E_ROOT, '--json', 'find', 'ticket', '--kind', 'view'],
      io,
    );
    expect(loose).toBe(0);
    const looseData = JSON.parse(stdout()) as { data: { matchCount: number } };

    const { io: io2, stdout: out2 } = captureIo(E2E_ROOT);
    const strict = await runCli(
      ['--root', E2E_ROOT, '--json', 'find', 'ticket', '--kind', 'view', '--exact'],
      io2,
    );
    expect(strict).toBe(0);
    const strictData = JSON.parse(out2()) as { data: { matchCount: number } };
    expect(looseData.data.matchCount).toBeGreaterThan(0);
    expect(strictData.data.matchCount).toBe(0);
  });

  it('find with zero hits exits 0', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(
      ['--root', E2E_ROOT, '--json', 'find', 'zzz-no-such-symbol-xyz'],
      io,
    );
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as { data: { matchCount: number } };
    expect(envelope.data.matchCount).toBe(0);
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

  it('context entity markdown matches extension formatter on jmix-composite-e2e', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const expected = formatEntityContextMarkdown(scan, ticketId, {
      workspaceRoot: E2E_ROOT,
    });

    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, 'context', 'entity', ticketId], io);
    expect(code).toBe(0);
    expect(stdout()).toBe(`${expected}\n`);
  });

  it('context entity --json returns EntityCardModel with diagnostics buckets', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(
      [
        '--root',
        E2E_ROOT,
        '--json',
        'context',
        'entity',
        entityNodeId('com.e2e.common.entity.Ticket'),
      ],
      io,
    );
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      command: string;
      ok: boolean;
      data: {
        header: { fqn: string };
        diagnostics: {
          violations: unknown[];
          unknown: unknown[];
          parseErrors: unknown[];
          otherGaps: unknown[];
          unresolved: unknown[];
          conflicts: unknown[];
        };
      };
    };
    expect(envelope.command).toBe('context');
    expect(envelope.ok).toBe(true);
    expect(envelope.data.header.fqn).toBe('com.e2e.common.entity.Ticket');
    expect(envelope.data.diagnostics).toMatchObject({
      violations: expect.any(Array),
      unknown: expect.any(Array),
      parseErrors: expect.any(Array),
      otherGaps: expect.any(Array),
      unresolved: expect.any(Array),
      conflicts: expect.any(Array),
    });
  });

  it('context entity resolves by FQN, prefixed name, and stripped name', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const expected = formatEntityContextMarkdown(scan, ticketId, { workspaceRoot: E2E_ROOT });

    for (const target of [
      'com.e2e.common.entity.Ticket',
      'e2e_Ticket',
      'Ticket',
    ] as const) {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'context', 'entity', target], io);
      expect(code).toBe(0);
      expect(stdout()).toBe(`${expected}\n`);
    }
  });

  it('context entity --json applies .cursorignore export filtering like Markdown', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-ctx-json-'));
    try {
      fs.cpSync(E2E_ROOT, tmp, { recursive: true });
      fs.writeFileSync(path.join(tmp, '.cursorignore'), '**/Ticket.java\n');

      const { io, stdout } = captureIo(tmp);
      const code = await runCli(['--root', tmp, '--json', 'context', 'entity', 'Ticket'], io);
      expect(code).toBe(0);

      const envelope = JSON.parse(stdout()) as {
        ok: boolean;
        data: {
          header: { javaFile: string; provenance: { file: string } };
          attributes: unknown[];
        };
      };
      expect(envelope.ok).toBe(true);
      expect(envelope.data.header.javaFile).toBe('[excluded]');
      expect(envelope.data.header.provenance.file).toBe('[excluded]');
      expect(envelope.data.attributes).toHaveLength(0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('context entity exits 2 and lists ambiguous targets in jmix-entities-mini', async () => {
    const miniRoot = path.join(CORE_FIXTURES, 'jmix-entities-mini');
    const { io, stdout, stderr } = captureIo(miniRoot);
    const code = await runCli(['--root', miniRoot, 'context', 'entity', 'fixt_Dup'], io);
    expect(code).toBe(2);
    expect(stderr()).toBe('');
    const md = stdout();
    expect(md).toContain('Ambiguous');
    expect(md).toContain('entity:');
    expect(md).toMatch(/`[^`]+\.java:\d+`/);

    const { io: io2, stdout: out2 } = captureIo(miniRoot);
    const jsonCode = await runCli(
      ['--root', miniRoot, '--json', 'context', 'entity', 'fixt_Dup'],
      io2,
    );
    expect(jsonCode).toBe(2);
    const envelope = JSON.parse(out2()) as {
      ok: boolean;
      data: { ambiguous: Array<{ nodeId: string; resolution: string }> };
    };
    expect(envelope.ok).toBe(false);
    expect(envelope.data.ambiguous).toHaveLength(2);
    expect(envelope.data.ambiguous.every((m) => m.resolution === 'ambiguous')).toBe(true);
  });

  it('context entity exits 1 when target is not found', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(
      ['--root', E2E_ROOT, 'context', 'entity', 'zzz-no-such-entity'],
      io,
    );
    expect(code).toBe(1);
    expect(stderr()).toContain('no entity matched');
  });

  it('context view markdown and JSON on jmix-composite-e2e Ticket.list', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ticketListId = viewNodeId('Ticket.list');
    const expected = formatViewContextMarkdown(scan, ticketListId, {
      workspaceRoot: E2E_ROOT,
    });

    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, 'context', 'view', 'Ticket.list'], io);
    expect(code).toBe(0);
    expect(stdout()).toBe(`${expected}\n`);

    const { io: io2, stdout: out2 } = captureIo(E2E_ROOT);
    const jsonCode = await runCli(
      ['--root', E2E_ROOT, '--json', 'context', 'view', ticketListId],
      io2,
    );
    expect(jsonCode).toBe(0);
    const envelope = JSON.parse(out2()) as {
      command: string;
      ok: boolean;
      data: {
        viewNodeId: string;
        header: { viewId: string; route?: string; controllerFile?: string; descriptorFile?: string };
        dataContainers: Array<{ containerId: string; entityFqn?: string }>;
        roles: Array<{ policies: Array<{ grantKind: string }> }>;
        menuItems: unknown[];
        diagnostics: {
          violations: unknown[];
          unknown: unknown[];
          parseErrors: unknown[];
          otherGaps: unknown[];
          unresolved: unknown[];
          conflicts: unknown[];
        };
      };
    };
    expect(envelope.command).toBe('context');
    expect(envelope.ok).toBe(true);
    expect(envelope.data.viewNodeId).toBe(ticketListId);
    expect(envelope.data.header.viewId).toBe('Ticket.list');
    expect(envelope.data.dataContainers.length).toBeGreaterThan(0);
    expect(envelope.data.roles.length).toBeGreaterThan(0);
    expect(envelope.data.menuItems.length).toBeGreaterThan(0);
    expect(envelope.data.diagnostics).toMatchObject({
      violations: expect.any(Array),
      unknown: expect.any(Array),
      parseErrors: expect.any(Array),
      otherGaps: expect.any(Array),
      unresolved: expect.any(Array),
      conflicts: expect.any(Array),
    });
  });

  it('context view redacts descriptorPath when descriptor XML is in .cursorignore', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-ctx-view-xml-'));
    try {
      fs.cpSync(E2E_ROOT, tmp, { recursive: true });
      fs.writeFileSync(path.join(tmp, '.cursorignore'), '**/ticket-list-view.xml\n');

      const { io: ioMd, stdout: mdOut } = captureIo(tmp);
      const mdCode = await runCli(['--root', tmp, 'context', 'view', 'Ticket.list'], ioMd);
      expect(mdCode).toBe(0);
      expect(mdOut()).toContain('**Descriptor path:** `[excluded]`');
      expect(mdOut()).not.toMatch(/Descriptor path:.*ticket-list-view\.xml/);

      const { io, stdout } = captureIo(tmp);
      const code = await runCli(
        ['--root', tmp, '--json', 'context', 'view', viewNodeId('Ticket.list')],
        io,
      );
      expect(code).toBe(0);
      const envelope = JSON.parse(stdout()) as {
        ok: boolean;
        data: {
          header: {
            descriptorPath?: string;
            descriptorFile?: string;
            descriptorProvenance?: { file: string };
          };
        };
      };
      expect(envelope.ok).toBe(true);
      expect(envelope.data.header.descriptorPath).toBe('[excluded]');
      expect(envelope.data.header.descriptorFile).toBe('[excluded]');
      expect(envelope.data.header.descriptorProvenance?.file).toBe('[excluded]');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('context view TicketReaderRole lists Ticket.list as an explicit grant', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, '--json', 'context', 'view', 'Ticket.list'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      data: {
        roles: Array<{ code: string; policies: Array<{ grantKind: string; viewIds: string[] }> }>;
      };
    };
    const reader = envelope.data.roles.find((r) => r.code === 'ticket-reader');
    expect(reader).toBeDefined();
    const listPolicy = reader!.policies.find((p) => p.viewIds.includes('Ticket.list'));
    expect(listPolicy?.grantKind).toBe('explicit');
  });

  it('context view exits 1 when target is not found', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, 'context', 'view', 'zzz-no-such-view'], io);
    expect(code).toBe(1);
    expect(stderr()).toContain('no view matched');
  });

  it('context view exits 2 for ambiguous duplicate view id in jmix-views-mini', async () => {
    const viewsRoot = path.join(CORE_FIXTURES, 'jmix-views-mini');
    const { io, stdout } = captureIo(viewsRoot);
    const code = await runCli(['--root', viewsRoot, 'context', 'view', 'Dup.shared'], io);
    expect(code).toBe(2);
    const md = stdout();
    expect(md).toContain('Ambiguous');
    expect(md).toContain('view:');
    expect(md).toMatch(/`[^`]+\.java:\d+`/);
  });

  it('context view exits 2 for ambiguous duplicate view id in a temp copy', async () => {
    const viewsRoot = path.join(CORE_FIXTURES, 'jmix-views-mini');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-ctx-view-dup-'));
    try {
      fs.cpSync(viewsRoot, tmp, { recursive: true });
      const { io, stdout } = captureIo(tmp);
      const code = await runCli(['--root', tmp, '--json', 'context', 'view', 'Dup.shared'], io);
      expect(code).toBe(2);
      const envelope = JSON.parse(stdout()) as {
        ok: boolean;
        data: { ambiguous: Array<{ nodeId: string; viewId: string }> };
      };
      expect(envelope.ok).toBe(false);
      expect(envelope.data.ambiguous).toHaveLength(2);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('context exits 2 when subject or target is missing', async () => {
    const { io: io1, stderr: err1 } = captureIo(E2E_ROOT);
    expect(await runCli(['--root', E2E_ROOT, 'context'], io1)).toBe(2);
    expect(err1()).toContain('requires a subject');

    const { io: io2, stderr: err2 } = captureIo(E2E_ROOT);
    expect(await runCli(['--root', E2E_ROOT, 'context', 'entity'], io2)).toBe(2);
    expect(err2()).toContain('requires a target');

    const { io: io3, stderr: err3 } = captureIo(E2E_ROOT);
    expect(await runCli(['--root', E2E_ROOT, 'context', 'module', 'x'], io3)).toBe(2);
    expect(err3()).toContain('unknown context subject');
  });

  it('check exits 1 when violations exist on jmix-composite-e2e', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, '--json', 'check'], io);
    expect(code).toBe(1);
    const envelope = JSON.parse(stdout()) as {
      command: string;
      ok: boolean;
      data: {
        rulesRequested: null;
        diagnostics: { violations: unknown[]; unknown: unknown[] };
        scanIssues: { gaps: unknown[]; unresolved: unknown[]; conflicts: unknown[] };
      };
    };
    expect(envelope.command).toBe('check');
    expect(envelope.ok).toBe(false);
    expect(envelope.data.diagnostics.violations.length).toBeGreaterThan(0);
    expect(envelope.data.scanIssues.gaps).toEqual(expect.any(Array));
  });

  it('check exits 0 when only unknown diagnostics exist in a temp copy', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-check-unknown-'));
    try {
      fs.cpSync(E2E_ROOT, tmp, { recursive: true });
      const removeMessageBundles = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            removeMessageBundles(full);
            continue;
          }
          if (entry.name === 'messages.properties' || entry.name.startsWith('messages_')) {
            fs.unlinkSync(full);
          }
        }
      };
      removeMessageBundles(tmp);

      const { io, stdout } = captureIo(tmp);
      const code = await runCli(
        ['--root', tmp, '--json', 'check', '--rule', 'missing-message-key'],
        io,
      );
      expect(code).toBe(0);
      const envelope = JSON.parse(stdout()) as {
        ok: boolean;
        data: { diagnostics: { violations: unknown[]; unknown: unknown[] } };
      };
      expect(envelope.ok).toBe(true);
      expect(envelope.data.diagnostics.violations).toHaveLength(0);
      expect(envelope.data.diagnostics.unknown.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('check --rule filters and unknown rule exits 2', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const filtered = await runCli(
      [
        '--root',
        E2E_ROOT,
        '--json',
        'check',
        '--rule',
        'missing-message-key',
        '--rule',
        'column-not-in-liquibase',
      ],
      io,
    );
    expect(filtered).toBe(1);
    const data = JSON.parse(stdout()) as { data: { rulesRequested: string[] | null } };
    expect(data.data.rulesRequested).toBeNull();

    const { io: io2, stderr } = captureIo(E2E_ROOT);
    const badRule = await runCli(['--root', E2E_ROOT, 'check', '--rule', 'wizard-lint'], io2);
    expect(badRule).toBe(2);
    expect(stderr()).toContain('unknown diagnostic rule');

    const { io: io3, stderr: err3 } = captureIo(E2E_ROOT);
    const changed = await runCli(
      ['--root', E2E_ROOT, 'check', '--changed-since', 'HEAD'],
      io3,
    );
    expect(changed).toBe(2);
    expect(err3()).toContain('not implemented');
  });

  it('map includes properties and counts as Markdown by default', async () => {
    const { io, stdout } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, 'map'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('# Jmix project map');
    expect(out).toContain('## Counts');
    expect(out).toContain('## Gradle modules');
    expect(out).toContain('jmix-navigator summary --json');
    expect(out).not.toContain(path.resolve(E2E_ROOT));
    expect(out).not.toContain('**Workspace:**');

    const { io: io2, stdout: out2 } = captureIo(E2E_ROOT);
    await runCli(['--root', E2E_ROOT, '--json', 'map'], io2);
    const envelope = JSON.parse(out2()) as {
      command: string;
      workspaceRoot: string;
      data: { counts: { entities: number }; refreshCommands: string[] };
    };
    expect(envelope.command).toBe('map');
    expect(envelope.workspaceRoot).toBe(path.resolve(E2E_ROOT));
    expect(envelope.data.counts.entities).toBeGreaterThan(0);
    expect(envelope.data.refreshCommands.length).toBeGreaterThan(0);
    expect(envelope.data).not.toHaveProperty('workspaceRoot');
    expect(JSON.stringify(envelope.data)).not.toContain(path.resolve(E2E_ROOT));
  });

  it('map modules exits 2 with roadmap message', async () => {
    const { io, stderr } = captureIo(E2E_ROOT);
    const code = await runCli(['--root', E2E_ROOT, 'map', 'modules'], io);
    expect(code).toBe(2);
    expect(stderr()).toContain('module coupling');
  });
});

describe('scan command', () => {
  const fixturesParent = path.dirname(E2E_ROOT);

  it('prints human-readable output', async () => {
    const rel = path.relative(fixturesParent, E2E_ROOT);
    const { io, stdout } = captureIo(fixturesParent);
    const code = await runScanCommand([rel], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('Jmix detected: yes');
    expect(out).toContain('Facts:');
    expect(out).not.toMatch(/^\{/m);
  });

  it('prints valid ProjectScanResult JSON with --json', async () => {
    const rel = path.relative(fixturesParent, E2E_ROOT);
    const { io, stdout, stderr } = captureIo(fixturesParent);
    const code = await runScanCommand([rel, '--json'], io);
    expect(code).toBe(0);
    expect(stderr()).toBe('');
    const parsed = JSON.parse(stdout()) as { schemaVersion: string };
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('exits 1 for missing path argument', async () => {
    const { io, stderr } = captureIo(fixturesParent);
    const code = await runScanCommand([], io);
    expect(code).toBe(1);
    expect(stderr()).toContain('missing required <path>');
  });

  it('exits 1 for non-existent path', async () => {
    const { io, stderr } = captureIo(fixturesParent);
    const code = await runScanCommand(['does-not-exist-xyz'], io);
    expect(code).toBe(1);
    expect(stderr()).toContain('does not exist');
  });

  it('runCli scan matches runScanCommand', async () => {
    const rel = path.relative(fixturesParent, E2E_ROOT);
    const direct = captureIo(fixturesParent);
    const viaCli = captureIo(fixturesParent);
    const codeDirect = await runScanCommand([rel, '--json'], direct.io);
    const codeCli = await runCli(['scan', rel, '--json'], viaCli.io);
    expect(codeDirect).toBe(0);
    expect(codeCli).toBe(codeDirect);
    expect(viaCli.stdout()).toBe(direct.stdout());
  });
});

describe('jmix-navigator binary', () => {
  it('runs from dist after build with --json summary', () => {
    const run = spawnCliCaptured(['--root', E2E_ROOT, '--json', 'summary']);
    expect(run.status).toBe(0);
    expect(run.stderr).toBe('');
    const parsed = JSON.parse(run.stdout) as { command: string; ok: boolean };
    expect(parsed.command).toBe('summary');
    expect(parsed.ok).toBe(true);
  });

  it('scan subcommand runs from dist with --json', () => {
    const run = spawnCliCaptured(['scan', E2E_ROOT, '--json']);
    expect(run.status).toBe(0);
    expect(run.stderr).toBe('');
    const parsed = JSON.parse(run.stdout) as { schemaVersion: string; entities: unknown[] };
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.entities.length).toBeGreaterThan(0);
  });

  it('scan subcommand returns exit code 1 for invalid path', () => {
    const run = spawnCliCaptured(['scan', '/no/such/project-root']);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('does not exist');
  });
});