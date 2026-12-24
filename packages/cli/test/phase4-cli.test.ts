import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { runCli } from '../src/run-cli.js';
import {
  buildUiNavigationMap,
  entityNodeId,
  renderUiNavigationMermaid,
  scanProject,
} from '@jmix-navigator/core';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const E2E_ROOT = path.join(CORE_FIXTURES, 'jmix-composite-e2e');
const NAV_ROOT = path.join(CORE_FIXTURES, 'jmix-ui-navigation');
const MINI_ROOT = path.join(CORE_FIXTURES, 'jmix-entities-mini');

function captureIo(cwd: string) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const io = {
    stdout: (text: string) => stdout.push(text),
    stderr: (text: string) => stderr.push(text),
    cwd: () => cwd,
  };
  return { io, stdout: () => stdout.join(''), stderr: () => stderr.join('') };
}

function initGitRepo(dir: string): void {
  const run = (args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  run(['init']);
  run(['branch', '-M', 'main']);
  run(['config', 'user.email', 't@example.com']);
  run(['config', 'user.name', 'Test']);
  run(['add', '.']);
  run(['commit', '-m', 'initial']);
}

describe('Phase 4 CLI projections', () => {
  describe('nav', () => {
    it('emits Mermaid by default on jmix-ui-navigation', async () => {
      const scan = await scanProject(NAV_ROOT);
      const map = buildUiNavigationMap(NAV_ROOT, scan);
      const expected = renderUiNavigationMermaid(map);

      const { io, stdout } = captureIo(NAV_ROOT);
      const code = await runCli(['--root', NAV_ROOT, 'nav'], io);
      expect(code).toBe(0);
      expect(stdout()).toBe(expected);
    });

    it('emits JSON envelope with --json', async () => {
      const { io, stdout } = captureIo(NAV_ROOT);
      const code = await runCli(['--root', NAV_ROOT, '--json', 'nav'], io);
      expect(code).toBe(0);
      const envelope = JSON.parse(stdout()) as {
        command: string;
        ok: boolean;
        data: { map: { edges: unknown[] }; mermaid: string };
      };
      expect(envelope.command).toBe('nav');
      expect(envelope.ok).toBe(true);
      expect(envelope.data.map.edges.length).toBeGreaterThan(0);
      expect(envelope.data.mermaid).toMatch(/^flowchart/);
    });

    it('rejects unknown options', async () => {
      const { io, stderr } = captureIo(NAV_ROOT);
      const code = await runCli(['--root', NAV_ROOT, 'nav', '--nope'], io);
      expect(code).toBe(2);
      expect(stderr()).toContain('unknown option');
    });
  });

  describe('slice', () => {
    it('renders entity slice Mermaid for Ticket', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'slice', 'Ticket'], io);
      expect(code).toBe(0);
      expect(stdout()).toMatch(/^flowchart TB/);
      expect(stdout()).toContain('Ticket');
    });

    it('exits 2 when entity is missing', async () => {
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'slice'], io);
      expect(code).toBe(2);
      expect(stderr()).toContain('entity name');
    });

    it('exits 1 when entity not found', async () => {
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'slice', 'zzz-no-entity'], io);
      expect(code).toBe(1);
      expect(stderr()).toContain('not found');
    });

    it('grouped-entities returns stats', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'slice', 'grouped-entities'], io);
      expect(code).toBe(0);
      expect(stdout()).toContain('Grouped entity graph');
    });

    it('slice er --entity emits erDiagram', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'slice', 'er', '--entity', 'Ticket'], io);
      expect(code).toBe(0);
      expect(stdout()).toMatch(/^erDiagram/);
    });
  });

  describe('focus', () => {
    it('builds focus graph JSON for Ticket entity', async () => {
      const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(
        ['--root', E2E_ROOT, '--json', 'focus', ticketId, '--hops', '1'],
        io,
      );
      expect(code).toBe(0);
      const envelope = JSON.parse(stdout()) as {
        data: { graph: { centerId: string; nodes: unknown[] } };
      };
      expect(envelope.data.graph.centerId).toBe(ticketId);
      expect(envelope.data.graph.nodes.length).toBeGreaterThan(0);
    });

    it('exits 2 without center id', async () => {
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'focus'], io);
      expect(code).toBe(2);
      expect(stderr()).toContain('center node id');
    });

    it('exits 1 for unknown center', async () => {
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'focus', 'node:zzz-missing'], io);
      expect(code).toBe(1);
      expect(stderr()).toContain('not found');
    });

    it('rejects invalid --hops', async () => {
      const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(
        ['--root', E2E_ROOT, 'focus', ticketId, '--hops', '3'],
        io,
      );
      expect(code).toBe(2);
      expect(stderr()).toContain('--hops must be 1 or 2');
    });
  });

  describe('tablelens', () => {
    it('prints entity table on e2e', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(
        ['--root', E2E_ROOT, 'tablelens', '--kind', 'entity', '--limit', '5'],
        io,
      );
      expect(code).toBe(0);
      expect(stdout()).toContain('TableLens metrics');
      expect(stdout()).toContain('Entities');
    });

    it('JSON envelope includes metrics', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, '--json', 'tablelens'], io);
      expect(code).toBe(0);
      const envelope = JSON.parse(stdout()) as {
        data: { metrics: { entities: unknown[]; summary: { totals: { entities: number } } } };
      };
      expect(envelope.data.metrics.summary.totals.entities).toBeGreaterThan(0);
    });

    it('rejects unknown kind', async () => {
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'tablelens', '--kind', 'wizard'], io);
      expect(code).toBe(2);
      expect(stderr()).toContain('unknown kind');
    });
  });

  describe('terms', () => {
    it('finds Ticket-related terms', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'terms', 'Ticket', '--limit', '5'], io);
      expect(code).toBe(0);
      expect(stdout()).toContain('Business term search');
      expect(stdout()).toContain('Ticket');
    });

    it('exits 0 with empty hits', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(
        ['--root', E2E_ROOT, '--json', 'terms', 'zzznotermzzz'],
        io,
      );
      expect(code).toBe(0);
      const envelope = JSON.parse(stdout()) as { data: { hits: unknown[] } };
      expect(envelope.data.hits).toHaveLength(0);
    });

    it('exits 2 when query missing', async () => {
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'terms'], io);
      expect(code).toBe(2);
      expect(stderr()).toContain('non-empty query');
    });
  });

  describe('timeline', () => {
    it('prints schema chronology on e2e', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'timeline', '--limit', '3'], io);
      expect(code).toBe(0);
      expect(stdout()).toContain('Schema chronology');
    });

    it('filters by --table', async () => {
      const { io, stdout } = captureIo(E2E_ROOT);
      const code = await runCli(
        ['--root', E2E_ROOT, 'timeline', '--table', 'ZZZ_NO_TABLE_XYZ'],
        io,
      );
      expect(code).toBe(0);
      expect(stdout()).toContain('No tables matching');
    });
  });

  describe('changes', () => {
    it('exits 2 when base ref missing', async () => {
      const { io, stderr } = captureIo(E2E_ROOT);
      const code = await runCli(['--root', E2E_ROOT, 'changes'], io);
      expect(code).toBe(2);
      expect(stderr()).toContain('baseRef');
    });

    it('rejects invalid git ref', async () => {
      const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-cli-changes-ref-'));
      try {
        cpSync(MINI_ROOT, tmp, { recursive: true });
        initGitRepo(tmp);
        const { io, stderr } = captureIo(tmp);
        const code = await runCli(['--root', tmp, 'changes', '-n'], io);
        expect(code).toBe(2);
        const err = stderr();
        expect(err).toMatch(/leading/i);
        expect(err.match(/^Error:/gm)?.length).toBe(1);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });

    it('serializes entity attribute/relation deltas in JSON output', async () => {
      const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-cli-changes-deltas-'));
      try {
        cpSync(MINI_ROOT, tmp, { recursive: true });
        initGitRepo(tmp);
        const run = (args: string[]) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });

        const customerPath = path.join(tmp, 'core/src/main/java/com/fixture/entity/Customer.java');
        const customerSrc = readFileSync(customerPath, 'utf8');
        writeFileSync(
          customerPath,
          customerSrc.replace(
            'private String note;',
            'private String note;\n\n    @Column(name = "EXTRA_REF")\n    private String extraRef;',
          ),
          'utf8',
        );
        run(['add', customerPath]);
        run(['commit', '-m', 'add attribute']);

        const assertDeltas = (raw: string) => {
          const envelope = JSON.parse(raw) as {
            ok: boolean;
            data: {
              entities: {
                deltas: Record<
                  string,
                  { attributesAdded: string[]; relationsAdded: string[] }
                >;
              };
            };
          };
          expect(envelope.ok).toBe(true);
          const deltaEntries = Object.values(envelope.data.entities.deltas);
          expect(deltaEntries.length).toBeGreaterThan(0);
          const withAttrChange = deltaEntries.some((d) => d.attributesAdded.length > 0);
          expect(withAttrChange).toBe(true);
        };

        const { io: io1, stdout: out1 } = captureIo(tmp);
        expect(await runCli(['--root', tmp, '--json', 'changes', 'HEAD~1', 'HEAD'], io1)).toBe(0);
        assertDeltas(out1());

        const { io: io2, stdout: out2 } = captureIo(tmp);
        expect(
          await runCli(
            ['--root', tmp, 'changes', 'HEAD~1', 'HEAD', '--format', 'json'],
            io2,
          ),
        ).toBe(0);
        assertDeltas(out2());
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }, 120_000);

    it('produces semantic diff markdown in temp git repo', async () => {
      const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-cli-changes-'));
      try {
        cpSync(MINI_ROOT, tmp, { recursive: true });
        initGitRepo(tmp);
        const { io, stdout } = captureIo(tmp);
        const code = await runCli(['--root', tmp, 'changes', 'HEAD', 'HEAD'], io);
        expect(code).toBe(0);
        expect(stdout()).toContain('# Semantic project diff');
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });

    it('emits JSON with --format json', async () => {
      const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-cli-changes-json-'));
      try {
        cpSync(MINI_ROOT, tmp, { recursive: true });
        initGitRepo(tmp);
        const { io, stdout } = captureIo(tmp);
        const code = await runCli(
          ['--root', tmp, 'changes', 'HEAD', 'HEAD', '--format', 'json'],
          io,
        );
        expect(code).toBe(0);
        const envelope = JSON.parse(stdout()) as { command: string; data: { baseRef: string } };
        expect(envelope.command).toBe('changes');
        expect(envelope.data.baseRef).toBeDefined();
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    });
  });
});