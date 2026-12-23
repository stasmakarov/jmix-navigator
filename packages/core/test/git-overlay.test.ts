import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { collectGitOverlay } from '../src/git/git-overlay.js';

function assertNoHostAbsolutePaths(value: unknown, seen = new Set<unknown>()): void {
  if (value === null || value === undefined) {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  if (typeof value === 'string') {
    expect(path.isAbsolute(value)).toBe(false);
    expect(value).not.toMatch(/^[A-Za-z]:\\/);
    return;
  }
  if (Array.isArray(value)) {
    seen.add(value);
    for (const item of value) {
      assertNoHostAbsolutePaths(item, seen);
    }
    return;
  }
  if (typeof value === 'object') {
    seen.add(value);
    for (const v of Object.values(value as Record<string, unknown>)) {
      assertNoHostAbsolutePaths(v, seen);
    }
  }
}

function initGitRepo(dir: string): void {
  const run = (args: string[]) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  run(['init']);
  run(['branch', '-M', 'main']);
  run(['config', 'user.email', 't@example.com']);
  run(['config', 'user.name', 'Test']);
}

describe('collectGitOverlay', () => {
  it('returns available:false for a non-git temp directory', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-git-overlay-nogit-'));
    try {
      const result = await collectGitOverlay(tmp);
      expect(result.available).toBe(false);
      expect(result.reason).toBe('not a git repository');
      expect(result.changedFiles).toEqual([]);
      expect(result.hotspots).toEqual([]);
      expect(result.recentCommits).toEqual([]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('collects status, hotspots, and commits in a temp git repo without absolute paths', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-git-overlay-repo-'));
    try {
      initGitRepo(tmp);
      const run = (args: string[]) =>
        execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });

      mkdirSync(path.join(tmp, 'src'), { recursive: true });
      writeFileSync(path.join(tmp, 'tracked.txt'), 'one\n', 'utf8');
      writeFileSync(path.join(tmp, '.cursorignore'), 'secret/\n', 'utf8');
      mkdirSync(path.join(tmp, 'secret'), { recursive: true });
      writeFileSync(path.join(tmp, 'secret', 'ignored.txt'), 'x\n', 'utf8');

      run(['add', 'tracked.txt', '.cursorignore']);
      run(['commit', '-m', 'initial']);

      for (let i = 0; i < 3; i++) {
        writeFileSync(path.join(tmp, `hot-${i}.txt`), `${i}\n`, 'utf8');
        run(['add', `hot-${i}.txt`]);
        run(['commit', '-m', `hot ${i}`]);
      }

      writeFileSync(path.join(tmp, 'tracked.txt'), 'two\n', 'utf8');
      writeFileSync(path.join(tmp, 'dirty.txt'), 'new\n', 'utf8');

      const result = await collectGitOverlay(tmp, { sinceDays: 30, respectCursorIgnore: true });
      expect(result.available).toBe(true);
      assertNoHostAbsolutePaths(result);

      const paths = result.changedFiles.map((c) => c.path);
      expect(paths).toContain('tracked.txt');
      expect(paths).not.toContain('secret/ignored.txt');

      expect(result.hotspots.some((h) => h.path.startsWith('hot-'))).toBe(true);
      expect(result.recentCommits.length).toBeGreaterThanOrEqual(3);
      for (const commit of result.recentCommits) {
        expect(commit.hash.length).toBeGreaterThan(5);
        expect(commit.files.every((f) => !f.startsWith('secret/'))).toBe(true);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});