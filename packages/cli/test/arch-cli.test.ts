import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { runCli } from '../src/run-cli.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const MM3A = path.join(CORE_FIXTURES, 'jmix-multimodule-3a');
const SINGLE = path.join(CORE_FIXTURES, 'jmix-project-props-mini');

function captureIo(cwd: string) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const io = {
    stdout: (t: string) => stdout.push(t),
    stderr: (t: string) => stderr.push(t),
    cwd: () => cwd,
  };
  return { io, stdout: () => stdout.join(''), stderr: () => stderr.join('') };
}

function assertNoAbsolutePaths(value: unknown, tmpRoots: string[], seen = new Set<unknown>()): void {
  if (value === null || value === undefined) {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  if (typeof value === 'string') {
    for (const root of tmpRoots) {
      expect(value.includes(path.resolve(root))).toBe(false);
    }
    expect(path.isAbsolute(value)).toBe(false);
    expect(value).not.toMatch(/^[A-Za-z]:\\/);
    return;
  }
  if (Array.isArray(value)) {
    seen.add(value);
    for (const item of value) {
      assertNoAbsolutePaths(item, tmpRoots, seen);
    }
    return;
  }
  if (typeof value === 'object') {
    seen.add(value);
    for (const v of Object.values(value as Record<string, unknown>)) {
      assertNoAbsolutePaths(v, tmpRoots, seen);
    }
  }
}

describe('arch CLI', () => {
  it('arch check returns zero BP findings for single-module without jmix-navigator.yml', async () => {
    const { io, stdout } = captureIo(SINGLE);
    const code = await runCli(['--root', SINGLE, '--json', 'arch', 'check'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as { data: { summary: { activeCount: number } } };
    expect(envelope.data.summary.activeCount).toBe(0);
    assertNoAbsolutePaths(envelope.data, [SINGLE]);
  });

  it('arch check reports BP findings on jmix-multimodule-3a without absolute paths in data', async () => {
    const { io, stdout } = captureIo(MM3A);
    const code = await runCli(['--root', MM3A, '--json', 'arch', 'check'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      data: {
        architecture: { findings: { ruleId: string; evidence: { file: string }[] }[] };
        summary: { activeCount: number };
      };
    };
    expect(envelope.data.summary.activeCount).toBeGreaterThan(0);
    expect(
      envelope.data.architecture.findings.some((f) => f.evidence.every((e) => !path.isAbsolute(e.file))),
    ).toBe(true);
    assertNoAbsolutePaths(envelope.data, [MM3A]);
  });

  it('arch check --fail-on-error exits 1 when errors exist on mm3a', async () => {
    const { io } = captureIo(MM3A);
    const code = await runCli(['--root', MM3A, 'arch', 'check', '--fail-on-error'], io);
    expect(code).toBe(1);
  });

  it('arch init dry-run prints yaml and does not write by default', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-init-'));
    cpSync(SINGLE, dir, { recursive: true });
    try {
      const { io, stdout } = captureIo(dir);
      const code = await runCli(['--root', dir, 'arch', 'init'], io);
      expect(code).toBe(0);
      expect(stdout()).toContain('schemaVersion');
      expect(existsSync(path.join(dir, 'jmix-navigator.yml'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('arch init --write creates yaml once and refuses overwrite', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-write-'));
    cpSync(SINGLE, dir, { recursive: true });
    try {
      const io1 = captureIo(dir);
      expect(await runCli(['--root', dir, 'arch', 'init', '--write'], io1.io)).toBe(0);
      expect(existsSync(path.join(dir, 'jmix-navigator.yml'))).toBe(true);

      const io2 = captureIo(dir);
      const code2 = await runCli(['--root', dir, 'arch', 'init', '--write'], io2.io);
      expect(code2).toBe(2);
      expect(io2.stderr().match(/already exists/g)?.length).toBe(1);
      expect(io2.stderr()).not.toContain('Usage:');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('arch init --write refuses symlinked jmix-navigator.yml (including --force)', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-init-symlink-'));
    const outside = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-init-out-'));
    cpSync(SINGLE, dir, { recursive: true });
    const outsideTarget = path.join(outside, 'captured.yml');
    writeFileSync(outsideTarget, 'pwned: true\n');
    symlinkSync(outsideTarget, path.join(dir, 'jmix-navigator.yml'));
    try {
      const { io, stderr } = captureIo(dir);
      const code = await runCli(['--root', dir, 'arch', 'init', '--write', '--force'], io);
      expect(code).toBe(2);
      expect(stderr()).toMatch(/symbolic link/i);
      expect(readFileSync(outsideTarget, 'utf8')).toBe('pwned: true\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('arch export-rules dry-run emits mdc frontmatter without writing', async () => {
    const { io, stdout } = captureIo(MM3A);
    const code = await runCli(['--root', MM3A, 'arch', 'export-rules'], io);
    expect(code).toBe(0);
    expect(stdout()).toContain('alwaysApply: false');
    expect(existsSync(path.join(MM3A, '.cursor/rules/jmix-navigator-project-map.mdc'))).toBe(false);
  });

  it('arch export-rules --write refuses symlinked .cursor directory', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-export-symlink-'));
    const outside = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-export-out-'));
    cpSync(SINGLE, dir, { recursive: true });
    writeFileSync(path.join(outside, 'outside-mdc.mdc'), 'outside\n');
    symlinkSync(outside, path.join(dir, '.cursor'));
    try {
      const { io, stderr } = captureIo(dir);
      const code = await runCli(['--root', dir, 'arch', 'export-rules', '--write'], io);
      expect(code).toBe(2);
      expect(stderr()).toMatch(/symbolic link/i);
      expect(existsSync(path.join(outside, 'jmix-navigator-project-map.mdc'))).toBe(false);
      expect(readFileSync(path.join(outside, 'outside-mdc.mdc'), 'utf8')).toBe('outside\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('arch export-rules --write creates rule file', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-export-'));
    cpSync(MM3A, dir, { recursive: true });
    const rulePath = path.join(dir, '.cursor/rules/jmix-navigator-project-map.mdc');
    try {
      const { io } = captureIo(dir);
      const code = await runCli(['--root', dir, 'arch', 'export-rules', '--write'], io);
      expect(code).toBe(0);
      expect(existsSync(rulePath)).toBe(true);
      const text = readFileSync(rulePath, 'utf8');
      expect(text).toContain('get_architecture_diagnostics');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('honors .cursorignore for arch check JSON paths', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-ignore-'));
    cpSync(MM3A, dir, { recursive: true });
    try {
      writeFileSync(
        path.join(dir, '.cursorignore'),
        'mm3-app-primary/app-core/src/main/java/com/mm3a/primary/layer/CoreFlowUiLeak.java\n',
      );
      const { io, stdout } = captureIo(dir);
      await runCli(['--root', dir, '--json', 'arch', 'check'], io);
      const envelope = JSON.parse(stdout()) as {
        data: { architecture: { findings: { evidence: { file: string }[] }[] } };
      };
      const files = envelope.data.architecture.findings.flatMap((f) => f.evidence.map((e) => e.file));
      expect(files.some((f) => f.includes('CoreFlowUiLeak.java'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('arch restructuring-plan dedupes module-map steps covered by BP-02/BP-09', async () => {
    const { io, stdout } = captureIo(MM3A);
    await runCli(['--root', MM3A, '--json', 'arch', 'restructuring-plan'], io);
    const envelope = JSON.parse(stdout()) as {
      data: { phases: { steps: { id: string; title: string }[] }[] };
    };
    const steps = envelope.data.phases.flatMap((p) => p.steps);
    const moduleCore = steps.filter((s) => s.id.startsWith('module:core-imports-flowui'));
    const moduleBom = steps.filter((s) => s.id.startsWith('module:mismatched-'));
    expect(moduleCore.length).toBe(0);
    expect(moduleBom.length).toBe(0);
    expect(steps.some((s) => s.title.startsWith('BP-02'))).toBe(true);
  });

  it('arch restructuring-plan returns phased steps with file:line evidence', async () => {
    const { io, stdout } = captureIo(MM3A);
    const code = await runCli(['--root', MM3A, '--json', 'arch', 'restructuring-plan'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      data: { phases: { phase: number; steps: { evidence: { file: string; line: number }[] }[] }[] };
    };
    const totalSteps = envelope.data.phases.reduce((n, p) => n + p.steps.length, 0);
    expect(totalSteps).toBeGreaterThan(0);
    expect(envelope.data.phases.some((p) => p.steps.some((s) => s.evidence.length > 0))).toBe(true);
    assertNoAbsolutePaths(envelope.data, [MM3A]);
  });

  it('services lists beans without absolute paths', async () => {
    const { io, stdout } = captureIo(MM3A);
    const code = await runCli(['--root', MM3A, '--json', 'services'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as { data: { total: number } };
    expect(envelope.data.total).toBeGreaterThan(0);
    assertNoAbsolutePaths(envelope.data, [MM3A]);
  });
});