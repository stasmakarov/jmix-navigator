import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { listVsixEntryNames, verifyVsixEntries } from '../../../scripts/verify-vsix.mjs';

describe('verifyVsixEntries', () => {
  it('accepts a minimal allowed layout', () => {
    const entries = [
      'extension.vsixmanifest',
      'extension/package.json',
      'extension/dist/extension.js',
      'extension/dist/mcp-server/cli.js',
      'extension/readme.md',
      'extension/changelog.md',
      'extension/LICENSE.txt',
      'extension/media/icon.png',
    ];
    const result = verifyVsixEntries(entries);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects forbidden paths', () => {
    const entries = [
      'extension/package.json',
      'extension/dist/extension.js',
      'extension/src/extension.ts',
      'extension/readme.md',
      'extension/changelog.md',
      'extension/LICENSE.txt',
    ];
    const result = verifyVsixEntries(entries);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('src/'))).toBe(true);
  });
});

describe('listVsixEntryNames', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const dir of tmpDirs) {
      try {
        execFileSync('rm', ['-rf', dir]);
      } catch {
        /* ignore */
      }
    }
    tmpDirs.length = 0;
  });

  it('reads entry names from a zip via unzip', () => {
    const dir = mkdirSync(path.join(os.tmpdir(), `vsix-test-${Date.now()}`), {
      recursive: true,
    });
    tmpDirs.push(dir);
    const vsix = path.join(dir, 'sample.vsix');
    const staging = path.join(dir, 'staging', 'extension');
    mkdirSync(path.join(staging, 'dist'), { recursive: true });
    writeFileSync(path.join(staging, 'package.json'), '{}');
    writeFileSync(path.join(staging, 'dist', 'extension.js'), '//');
    writeFileSync(path.join(staging, 'README.md'), '#');
    writeFileSync(path.join(staging, 'CHANGELOG.md'), '#');
    writeFileSync(path.join(staging, 'LICENSE'), 'Apache');
    execFileSync('zip', ['-qr', vsix, 'extension'], { cwd: path.join(dir, 'staging') });
    const names = listVsixEntryNames(vsix);
    expect(names).toContain('extension/dist/extension.js');
  });
});