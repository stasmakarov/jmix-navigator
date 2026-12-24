/**
 * Verify a jmix-navigator VSIX contains only allowed paths (no src/, test/, etc.)
 * and that extension/dist/extension.js loads without node_modules (jsonc-parser bundle check).
 * Invoked via `node scripts/verify-vsix.mjs` (no shebang: Vitest imports this on Windows).
 */
import { spawn } from 'node:child_process';
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const vscodePkg = path.join(repoRoot, 'packages/vscode');

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

const PROJECT_TREE_VIEW_ID = 'jmixNavigator.projectTree';
const TASKS_TREE_VIEW_ID = 'jmixNavigator.tasksTree';

/** Node built-ins and the VS Code API are the only runtime requires allowed in the bundle. */
const BUILTIN_MODULES = new Set(builtinModules);
/** @param {string} spec */
function isAllowedRuntimeRequire(spec) {
  if (spec === 'vscode' || spec.startsWith('node:')) {
    return true;
  }
  return BUILTIN_MODULES.has(spec) || BUILTIN_MODULES.has(spec.split('/')[0]);
}

/**
 * @param {Buffer} buf
 */
function findEndOfCentralDirectory(buf) {
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      return i;
    }
  }
  return -1;
}

/**
 * @typedef {{ name: string; localHeaderOffset: number; compression: number; compressedSize: number; uncompressedSize: number }} ZipCentralEntry
 */

/**
 * @param {Buffer} buf
 * @returns {ZipCentralEntry[]}
 */
function listZipCentralEntries(buf) {
  const eocd = findEndOfCentralDirectory(buf);
  if (eocd < 0) {
    throw new Error('Not a zip archive (no end of central directory)');
  }
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported');
  }
  /** @type {ZipCentralEntry[]} */
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== CD_SIG) {
      throw new Error('Corrupt zip central directory');
    }
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const compression = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
    entries.push({
      name,
      localHeaderOffset,
      compression,
      compressedSize,
      uncompressedSize,
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * @param {Buffer} buf
 * @param {ZipCentralEntry} entry
 * @returns {Buffer}
 */
function readZipEntryPayload(buf, entry) {
  const { localHeaderOffset, compression, compressedSize, uncompressedSize } = entry;
  if (buf.readUInt32LE(localHeaderOffset) !== LOCAL_SIG) {
    throw new Error(`Corrupt zip local header at offset ${localHeaderOffset}`);
  }
  const nameLen = buf.readUInt16LE(localHeaderOffset + 26);
  const extraLen = buf.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + nameLen + extraLen;
  const compressed = buf.subarray(dataStart, dataStart + compressedSize);
  if (compression === 0) {
    return compressed;
  }
  if (compression === 8) {
    return zlib.inflateRawSync(compressed, { maxOutputLength: uncompressedSize || undefined });
  }
  throw new Error(`Unsupported zip compression method ${compression}`);
}

/**
 * @param {string} vsixPath
 * @param {string} entryName
 */
export function readVsixEntry(vsixPath, entryName) {
  const buf = readFileSync(vsixPath);
  const normalized = entryName.replace(/\\/g, '/');
  const entries = listZipCentralEntries(buf);
  const match = entries.find((e) => e.name.replace(/\\/g, '/') === normalized);
  if (!match) {
    throw new Error(`VSIX missing entry: ${entryName}`);
  }
  return readZipEntryPayload(buf, match);
}

/**
 * List zip entry names by reading the central directory (no `unzip` binary,
 * which is not available on Windows runners).
 * @param {string} vsixPath
 */
export function listVsixEntryNames(vsixPath) {
  const buf = readFileSync(vsixPath);
  return listZipCentralEntries(buf).map((e) => e.name);
}

/**
 * @param {string} jsSource
 * @returns {{ ok: boolean; errors: string[] }}
 */
export function assertNoBrokenRuntimeRequires(jsSource) {
  const errors = [];
  const re = /require\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  let m;
  while ((m = re.exec(jsSource)) !== null) {
    const spec = m[2];
    if (spec.startsWith('./') || spec.startsWith('../')) {
      errors.push(`bundled extension must not use relative require at runtime: require(${JSON.stringify(spec)})`);
      continue;
    }
    if (!isAllowedRuntimeRequire(spec)) {
      errors.push(`unexpected runtime require: require(${JSON.stringify(spec)})`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Source for a minimal vscode stub written beside the extracted extension (no JSON — uses functions).
 * @returns {string}
 */
export function buildMinimalVscodeMockModuleSource() {
  return `'use strict';
const treeRegistrations = [];
const noopDisposable = () => ({ dispose() {} });
class Disposable {
  constructor(callOnDispose) {
    this._callOnDispose = callOnDispose;
  }
  dispose() {
    if (this._callOnDispose) {
      this._callOnDispose();
      this._callOnDispose = undefined;
    }
  }
}
class EventEmitter {
  constructor() {
    this.event = () => noopDisposable();
  }
  fire() {}
  dispose() {}
}
class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}
class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}
class ThemeColor {
  constructor(id) {
    this.id = id;
  }
}
class ThemeIcon {
  constructor(id, color) {
    this.id = id;
    this.color = color;
  }
}
class TreeItem {
  constructor(label, collapsibleState) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}
class WorkspaceEdit {
  replace() {}
  delete() {}
  insert() {}
  createFile() {}
}
class RelativePattern {
  constructor(base, pattern) {
    this.base = base;
    this.pattern = pattern;
  }
}
class Uri {
  static file(p) {
    return { fsPath: p, scheme: 'file', path: p };
  }
  static joinPath(base, ...parts) {
    const basePath = base.fsPath || base.path;
    return Uri.file([basePath, ...parts].join('/').replace(/\\/+/g, '/'));
  }
}
const configuration = {
  get(key) {
    if (key === 'jmixNavigator.treeMode') return 'type';
    if (key === 'jmixNavigator.launchProfiles') return [];
    if (key === 'jmixNavigator.launchModule') return undefined;
    if (key === 'jmixNavigator.mcp.enabled') return false;
    if (key === 'jmixNavigator.tasks.dir') return 'cursor';
    return undefined;
  },
  async update() {},
};
module.exports = {
  Disposable,
  EventEmitter,
  Uri,
  StatusBarAlignment: { Left: 1 },
  ConfigurationTarget: { Global: 1 },
  TextEditorRevealType: { InCenter: 1 },
  workspace: {
    getConfiguration: () => configuration,
    workspaceFolders: undefined,
    onDidChangeConfiguration: () => noopDisposable(),
    onDidChangeWorkspaceFolders: () => noopDisposable(),
    onDidChangeTextDocument: () => noopDisposable(),
    onDidSaveTextDocument: () => noopDisposable(),
    fs: {
      readFile: async () => {
        const err = new Error('FileNotFound');
        err.code = 'FileNotFound';
        throw err;
      },
      writeFile: async () => {},
    },
    openTextDocument: async () => ({
      uri: Uri.file(''),
      getText: () => '',
      lineCount: 1,
      lineAt: () => ({ range: new Range(new Position(0, 0), new Position(0, 0)), text: '' }),
    }),
    createFileSystemWatcher: () => ({
      onDidCreate: () => noopDisposable(),
      onDidChange: () => noopDisposable(),
      onDidDelete: () => noopDisposable(),
      dispose: noopDisposable,
    }),
    applyEdit: async () => true,
  },
  env: {
    clipboard: { writeText: async () => {} },
    shell: '',
  },
  window: {
    registerTreeDataProvider(id, provider) {
      treeRegistrations.push({ id, provider });
      return noopDisposable();
    },
    createTreeView(id, options) {
      treeRegistrations.push({ id, provider: options.treeDataProvider });
      return {
        reveal: async () => {},
        dispose: noopDisposable,
        badge: undefined,
      };
    },
    createStatusBarItem: () => ({
      show() {},
      dispose() {},
      text: '',
      tooltip: '',
      command: '',
    }),
    showWarningMessage: async () => undefined,
    showInformationMessage: async () => undefined,
    showErrorMessage: async () => undefined,
    showQuickPick: async () => undefined,
    createTerminal: () => ({ show() {}, sendText() {}, dispose() {} }),
    showTextDocument: async () => ({ selection: {}, revealRange() {} }),
  },
  commands: {
    executeCommand: async () => undefined,
    registerCommand: () => noopDisposable(),
  },
  ThemeColor,
  ThemeIcon,
  TreeItem,
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  WorkspaceEdit,
  RelativePattern,
  Position,
  Range,
  lm: undefined,
  cursor: undefined,
};
module.exports.__getTreeRegistrations = () => treeRegistrations.slice();
`;
}

/**
 * Extract extension/dist/extension.js under destRoot/extension/ with vscode mock in node_modules.
 * destRoot must not sit under the repo (use os.tmpdir()).
 *
 * @param {Buffer} extensionJs
 * @param {string} destRoot
 * @returns {string} path to extension.js
 */
export function stageExtensionForIsolatedRequire(extensionJs, destRoot) {
  const extensionRoot = path.join(destRoot, 'extension');
  const distDir = path.join(extensionRoot, 'dist');
  const vscodeDir = path.join(extensionRoot, 'node_modules', 'vscode');
  mkdirSync(distDir, { recursive: true });
  mkdirSync(vscodeDir, { recursive: true });
  const extensionJsPath = path.join(distDir, 'extension.js');
  writeFileSync(extensionJsPath, extensionJs);
  writeFileSync(path.join(vscodeDir, 'package.json'), JSON.stringify({ name: 'vscode', main: 'index.js' }));
  writeFileSync(path.join(vscodeDir, 'index.js'), buildMinimalVscodeMockModuleSource());
  return extensionJsPath;
}

/**
 * @param {string} extensionJsPath absolute path to staged extension/dist/extension.js
 */
export function verifyIsolatedExtensionActivate(extensionJsPath) {
  const extensionRoot = path.dirname(path.dirname(extensionJsPath));
  const require = createRequire(extensionJsPath);
  const errors = [];
  let ext;
  try {
    ext = require(extensionJsPath);
  } catch (err) {
    return {
      ok: false,
      errors: [`require(dist/extension.js) failed: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`],
    };
  }
  if (typeof ext.activate !== 'function') {
    errors.push('extension bundle must export activate');
  }
  if (typeof ext.deactivate !== 'function') {
    errors.push('extension bundle must export deactivate');
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const vscodePath = path.join(extensionRoot, 'node_modules', 'vscode');
  const vscode = require(vscodePath);

  const context = {
    extensionUri: vscode.Uri.file(extensionRoot),
    extensionPath: extensionRoot,
    subscriptions: [],
  };

  try {
    ext.activate(context);
  } catch (err) {
    return {
      ok: false,
      errors: [
        `activate() threw: ${err instanceof Error ? err.message : String(err)}`,
      ],
    };
  }

  const trees =
    typeof vscode.__getTreeRegistrations === 'function'
      ? vscode.__getTreeRegistrations()
      : [];
  const projectTree = trees.find((t) => t.id === PROJECT_TREE_VIEW_ID);
  if (!projectTree) {
    errors.push(`activate() did not register tree data provider ${PROJECT_TREE_VIEW_ID}`);
  } else if (!projectTree.provider) {
    errors.push('tree data provider registration had no provider instance');
  }
  const tasksTree = trees.find((t) => t.id === TASKS_TREE_VIEW_ID);
  if (!tasksTree) {
    errors.push(`activate() did not register tree view ${TASKS_TREE_VIEW_ID}`);
  } else if (!tasksTree.provider) {
    errors.push('tasks tree view registration had no provider instance');
  }

  try {
    ext.deactivate();
  } catch (err) {
    errors.push(`deactivate() threw: ${err instanceof Error ? err.message : String(err)}`);
  }

  return { ok: errors.length === 0, errors };
}

/**
 * @param {string} vsixPath
 * @returns {{ ok: boolean; errors: string[] }}
 */
export function verifyPackagedExtensionLoads(vsixPath) {
  const errors = [];
  let extensionJs;
  try {
    extensionJs = readVsixEntry(vsixPath, 'extension/dist/extension.js');
  } catch (err) {
    return {
      ok: false,
      errors: [err instanceof Error ? err.message : String(err)],
    };
  }

  const src = extensionJs.toString('utf8');
  const reqCheck = assertNoBrokenRuntimeRequires(src);
  if (!reqCheck.ok) {
    errors.push(...reqCheck.errors);
    return { ok: false, errors };
  }

  const destRoot = path.join(
    os.tmpdir(),
    `jmix-navigator-vsix-verify-${process.pid}-${Date.now()}`,
  );
  try {
    const extensionJsPath = stageExtensionForIsolatedRequire(extensionJs, destRoot);
    const activateCheck = verifyIsolatedExtensionActivate(extensionJsPath);
    if (!activateCheck.ok) {
      errors.push(...activateCheck.errors);
    }
  } finally {
    try {
      rmSync(destRoot, { recursive: true, force: true });
    } catch {
      /* ignore cleanup failures */
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Walk from `startDir` to the filesystem root and collect package.json paths.
 * Node uses the nearest parent package.json to decide CJS vs ESM.
 * @param {string} startDir
 * @returns {string[]}
 */
export function parentPackageJsonPaths(startDir) {
  const found = [];
  let dir = path.resolve(startDir);
  for (;;) {
    const candidate = path.join(dir, 'package.json');
    if (exists(candidate)) {
      found.push(candidate);
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return found;
}

/**
 * Spawn `node cli.js --workspace …` in an isolated directory with no package.json
 * above the extract, send MCP initialize, and require a clean start.
 *
 * @param {Buffer} cliJs
 * @param {{ sidecarFiles?: Record<string, Buffer | string> }} [options]
 * @returns {Promise<{ ok: boolean; errors: string[] }>}
 */
export function verifyBundledMcpCliStarts(cliJs, options = {}) {
  const destRoot = path.join(
    os.tmpdir(),
    `jmix-navigator-mcp-cli-verify-${process.pid}-${Date.now()}`,
  );
  const errors = [];
  mkdirSync(destRoot, { recursive: true });
  const resolvedRoot = realpathSync(destRoot);
  const cliPath = path.join(resolvedRoot, 'cli.js');
  writeFileSync(cliPath, cliJs);
  for (const [name, contents] of Object.entries(options.sidecarFiles ?? {})) {
    writeFileSync(path.join(destRoot, name), contents);
  }

  const parentPkgs = parentPackageJsonPaths(path.dirname(resolvedRoot));
  if (parentPkgs.length > 0) {
    errors.push(
      `isolated MCP CLI dir must have no package.json above it; found: ${parentPkgs.join(', ')}`,
    );
  }

  const workspace = path.join(resolvedRoot, 'workspace');
  mkdirSync(workspace, { recursive: true });

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath, '--workspace', workspace], {
      cwd: resolvedRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (extraErrors = []) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      try {
        child.kill('SIGTERM');
      } catch {
        /* ignore */
      }
      try {
        rmSync(destRoot, { recursive: true, force: true });
      } catch {
        /* ignore cleanup failures */
      }
      const all = [...errors, ...extraErrors];
      resolve({ ok: all.length === 0, errors: all });
    };

    const timer = setTimeout(() => {
      finish([
        `bundled MCP CLI did not answer initialize within timeout; stderr=${JSON.stringify(stderr.slice(0, 500))}`,
      ]);
    }, 15000);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      const lines = stdout.split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        try {
          const msg = JSON.parse(line);
          if (msg && msg.id === 1 && msg.result) {
            const startErrors = mcpCliStartupErrors(stderr);
            finish(startErrors);
            return;
          }
        } catch {
          /* wait for a complete JSON-RPC line */
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      const startErrors = mcpCliStartupErrors(stderr);
      if (startErrors.length > 0 && /SyntaxError|Cannot use import statement outside a module/.test(stderr)) {
        finish(startErrors);
      }
    });
    child.on('error', (err) => {
      finish([`failed to spawn node cli.js: ${err instanceof Error ? err.message : String(err)}`]);
    });
    child.on('exit', (code, signal) => {
      if (settled) {
        return;
      }
      const startErrors = mcpCliStartupErrors(stderr);
      if (startErrors.length > 0) {
        finish(startErrors);
        return;
      }
      finish([
        `bundled MCP CLI exited before initialize response (code=${code}, signal=${signal}); stderr=${JSON.stringify(stderr.slice(0, 500))}; stdout=${JSON.stringify(stdout.slice(0, 500))}`,
      ]);
    });

    const initialize = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'jmix-navigator-vsix-verify', version: '0.0.0' },
      },
    };
    const sendInitialize = () => {
      if (!child.stdin.destroyed) {
        child.stdin.write(`${JSON.stringify(initialize)}\n`);
      }
    };
    if (child.pid) {
      sendInitialize();
    } else {
      child.once('spawn', sendInitialize);
    }
  });
}

/** @param {string} stderr */
function mcpCliStartupErrors(stderr) {
  const errors = [];
  if (/SyntaxError/.test(stderr) || /Cannot use import statement outside a module/.test(stderr)) {
    errors.push(`bundled MCP CLI SyntaxError on startup: ${stderr.trim().split('\n')[0]}`);
  }
  if (/MODULE_TYPELESS_PACKAGE_JSON/.test(stderr)) {
    errors.push('bundled MCP CLI emitted MODULE_TYPELESS_PACKAGE_JSON warning');
  }
  return errors;
}

/**
 * Extract extension/dist/mcp-server/cli.js (and optional sidecar) from a VSIX and
 * verify `node cli.js` starts cleanly.
 * @param {string} vsixPath
 * @returns {Promise<{ ok: boolean; errors: string[] }>}
 */
export async function verifyPackagedMcpCliLoads(vsixPath) {
  let cliJs;
  try {
    cliJs = readVsixEntry(vsixPath, 'extension/dist/mcp-server/cli.js');
  } catch (err) {
    return {
      ok: false,
      errors: [err instanceof Error ? err.message : String(err)],
    };
  }

  /** @type {Record<string, Buffer>} */
  const sidecarFiles = {};
  try {
    sidecarFiles['package.json'] = readVsixEntry(
      vsixPath,
      'extension/dist/mcp-server/package.json',
    );
  } catch {
    /* CJS bundle needs no sidecar package.json */
  }

  return verifyBundledMcpCliStarts(cliJs, { sidecarFiles });
}

const FORBIDDEN_PATTERNS = [
  /\/src\//,
  /\/test\//,
  /\/scripts\//,
  /\/vendor\//,
  /node_modules/,
  /tsconfig\.json$/,
  /vitest\.config/,
  /\.ts$/,
  /package-lock\.json$/,
];

/** @param {string[]} normalized extension/* paths (forward slashes) */
function hasEntry(normalized, suffix) {
  const lower = suffix.toLowerCase();
  return normalized.some((n) => n.toLowerCase() === `extension/${lower}`);
}

/**
 * @param {string[]} entryNames
 * @returns {{ ok: boolean; errors: string[] }}
 */
export function verifyVsixEntries(entryNames) {
  const errors = [];
  const normalized = entryNames.map((e) => e.replace(/\\/g, '/'));

  for (const name of normalized) {
    if (!name.startsWith('extension/') && !name.endsWith('.vsixmanifest') && name !== '[Content_Types].xml') {
      continue;
    }
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(name)) {
        errors.push(`forbidden entry: ${name} (matched ${pattern})`);
      }
    }
  }

  if (!hasEntry(normalized, 'package.json')) {
    errors.push('missing required entry: extension/package.json');
  }
  if (!hasEntry(normalized, 'dist/extension.js')) {
    errors.push('missing required entry: extension/dist/extension.js');
  }
  if (!hasEntry(normalized, 'dist/mcp-server/cli.js')) {
    errors.push('missing required entry: extension/dist/mcp-server/cli.js');
  }
  if (!hasEntry(normalized, 'dist/webview/tablelens.js')) {
    errors.push('missing required entry: extension/dist/webview/tablelens.js');
  }
  if (!hasEntry(normalized, 'dist/webview/tablelens.css')) {
    errors.push('missing required entry: extension/dist/webview/tablelens.css');
  }
  if (!hasEntry(normalized, 'readme.md')) {
    errors.push('missing required entry: extension/README.md (readme.md)');
  }
  if (!hasEntry(normalized, 'changelog.md')) {
    errors.push('missing required entry: extension/CHANGELOG.md (changelog.md)');
  }
  if (!hasEntry(normalized, 'license') && !hasEntry(normalized, 'license.txt')) {
    errors.push('missing required entry: extension/LICENSE or LICENSE.txt');
  }

  return { ok: errors.length === 0, errors };
}

/** @param {string} [vsixPath] */
export function resolveVsixPath(vsixPath) {
  if (vsixPath) {
    return path.resolve(vsixPath);
  }
  const pkg = JSON.parse(readFileSync(path.join(vscodePkg, 'package.json'), 'utf8'));
  const expected = `jmix-navigator-${pkg.version}.vsix`;
  const candidate = path.join(vscodePkg, expected);
  if (exists(candidate)) {
    return candidate;
  }
  const matches = readdirSync(vscodePkg).filter((f) => f.endsWith('.vsix'));
  if (matches.length === 1) {
    return path.join(vscodePkg, matches[0]);
  }
  throw new Error(
    `VSIX not found at ${candidate}${matches.length ? `; found: ${matches.join(', ')}` : ''}`,
  );
}

/** @param {string} p */
function exists(p) {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const arg = process.argv[2];
  const vsixPath = resolveVsixPath(arg);
  const entries = listVsixEntryNames(vsixPath);
  const layout = verifyVsixEntries(entries);
  const load = verifyPackagedExtensionLoads(vsixPath);
  const mcp = await verifyPackagedMcpCliLoads(vsixPath);

  const errors = [...layout.errors, ...load.errors, ...mcp.errors];

  console.log(`VSIX: ${vsixPath}`);
  console.log(`Entries (${entries.length}):`);
  for (const e of entries.sort()) {
    console.log(`  ${e}`);
  }

  if (errors.length > 0) {
    console.error('\nVerification failed:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log('\nVerification passed.');
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}