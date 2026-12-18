import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
        rmSync(dir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
    tmpDirs.length = 0;
  });

  it('reads entry names from a zip archive', () => {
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
    writeStoredZip(vsix, [
      'extension/package.json',
      'extension/dist/extension.js',
      'extension/README.md',
      'extension/CHANGELOG.md',
      'extension/LICENSE',
    ]);
    const names = listVsixEntryNames(vsix);
    expect(names).toContain('extension/dist/extension.js');
  });
});

/** Write a minimal ZIP with stored (uncompressed) empty entries. */
function writeStoredZip(zipPath: string, names: string[]): void {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const name of names) {
    const n = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n);
    centrals.push(central, n);
    offset += local.length + n.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  writeFileSync(zipPath, Buffer.concat([...locals, cd, eocd]));
}
