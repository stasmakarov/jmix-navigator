import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  assertNoBrokenRuntimeRequires,
  buildMinimalVscodeMockModuleSource,
  listVsixEntryNames,
  stageExtensionForIsolatedRequire,
  verifyIsolatedExtensionActivate,
  verifyPackagedExtensionLoads,
  verifyVsixEntries,
} from '../../../scripts/verify-vsix.mjs';

describe('verifyVsixEntries', () => {
  it('accepts a minimal allowed layout', () => {
    const entries = [
      'extension.vsixmanifest',
      'extension/package.json',
      'extension/dist/extension.js',
      'extension/dist/mcp-server/cli.js',
      'extension/dist/webview/tablelens.js',
      'extension/dist/webview/tablelens.css',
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

describe('assertNoBrokenRuntimeRequires', () => {
  it('rejects relative requires', () => {
    const result = assertNoBrokenRuntimeRequires(
      "const x = require('./impl/format'); module.exports = {};",
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('impl/format'))).toBe(true);
  });

  it('allows vscode and node builtins', () => {
    const result = assertNoBrokenRuntimeRequires(`
      const vscode = require('vscode');
      const fs = require('fs');
      const crypto = require('node:crypto');
      module.exports = {};
    `);
    expect(result.ok).toBe(true);
  });
});

describe('verifyIsolatedExtensionActivate', () => {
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

  it('loads a minimal extension bundle with mocked vscode', () => {
    const dir = mkdirSync(path.join(os.tmpdir(), `vsix-act-${Date.now()}`), {
      recursive: true,
    });
    tmpDirs.push(dir);
    const bundleSource = `
      const vscode = require('vscode');
      exports.activate = function activate() {
        vscode.window.registerTreeDataProvider('jmixNavigator.projectTree', {});
        vscode.window.createTreeView('jmixNavigator.tasksTree', { treeDataProvider: {} });
      };
      exports.deactivate = function deactivate() {};
    `;
    const extensionJsPath = stageExtensionForIsolatedRequire(Buffer.from(bundleSource), dir);
    const result = verifyIsolatedExtensionActivate(extensionJsPath);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('fails when activate does not register the project tree', () => {
    const dir = mkdirSync(path.join(os.tmpdir(), `vsix-act-bad-${Date.now()}`), {
      recursive: true,
    });
    tmpDirs.push(dir);
    const bundleSource = `
      exports.activate = function activate() {};
      exports.deactivate = function deactivate() {};
    `;
    const extensionJsPath = stageExtensionForIsolatedRequire(Buffer.from(bundleSource), dir);
    const result = verifyIsolatedExtensionActivate(extensionJsPath);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('jmixNavigator.projectTree'))).toBe(true);
  });

  it('writes a vscode mock that can be required', () => {
    const dir = mkdirSync(path.join(os.tmpdir(), `vsix-mock-${Date.now()}`), {
      recursive: true,
    });
    tmpDirs.push(dir);
    const mockPath = path.join(dir, 'vscode-mock.js');
    writeFileSync(mockPath, buildMinimalVscodeMockModuleSource());
    const requireCjs = createRequire(import.meta.url);
    const vscode = requireCjs(mockPath);
    expect(typeof vscode.window.registerTreeDataProvider).toBe('function');
  });
});

describe('verifyPackagedExtensionLoads', () => {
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

  it('rejects a VSIX whose extension.js has relative requires', () => {
    const dir = mkdirSync(path.join(os.tmpdir(), `vsix-load-${Date.now()}`), {
      recursive: true,
    });
    tmpDirs.push(dir);
    const vsix = path.join(dir, 'sample.vsix');
    writeStoredZip(vsix, [
      {
        name: 'extension/dist/extension.js',
        data: Buffer.from("require('./impl/format'); exports.activate = () => {}; exports.deactivate = () => {};", 'utf8'),
      },
    ]);
    const result = verifyPackagedExtensionLoads(vsix);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('impl/format'))).toBe(true);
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
    writeStoredZip(vsix, [
      { name: 'extension/package.json', data: Buffer.from('{}') },
      { name: 'extension/dist/extension.js', data: Buffer.from('//') },
      { name: 'extension/README.md', data: Buffer.from('#') },
      { name: 'extension/CHANGELOG.md', data: Buffer.from('#') },
      { name: 'extension/LICENSE', data: Buffer.from('Apache') },
    ]);
    const names = listVsixEntryNames(vsix);
    expect(names).toContain('extension/dist/extension.js');
  });
});

interface StoredZipEntry {
  name: string;
  data: Buffer;
}

/** Write a minimal ZIP with stored (uncompressed) entries. */
function writeStoredZip(zipPath: string, entries: StoredZipEntry[] | string[]): void {
  const normalized: StoredZipEntry[] =
    typeof entries[0] === 'string'
      ? (entries as string[]).map((name) => ({ name, data: Buffer.alloc(0) }))
      : (entries as StoredZipEntry[]);
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of normalized) {
    const n = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt32LE(data.length, 18);
    central.writeUInt32LE(data.length, 22);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    centrals.push(central, n);
    offset += local.length + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(normalized.length, 8);
  eocd.writeUInt16LE(normalized.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  writeFileSync(zipPath, Buffer.concat([...locals, cd, eocd]));
}