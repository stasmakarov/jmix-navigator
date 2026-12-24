/* global process, console */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, '..');
const require = createRequire(path.join(packageRoot, 'package.json'));

const FORBIDDEN = [/\/src\//, /\/test\//, /\/scripts\//, /\/vendor\//, /node_modules/, /\.ts$/];

function exists(p) {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}

function verifyStartreeVsix(vsixPath) {
  const { listVsixEntryNames, assertNoBrokenRuntimeRequires, readVsixEntry } =
    require('../../scripts/verify-vsix.mjs');
  const names = listVsixEntryNames(vsixPath);
  const errors = [];
  for (const name of names) {
    if (!name.startsWith('extension/')) {
      continue;
    }
    for (const pat of FORBIDDEN) {
      if (pat.test(name)) {
        errors.push(`forbidden VSIX entry: ${name}`);
      }
    }
  }
  const normalized = names.map((n) => n.replace(/\\/g, '/'));
  const hasEntry = (suffix) =>
    normalized.some((n) => n.toLowerCase() === `extension/${suffix.toLowerCase()}`);
  const requiredSuffixes = [
    'package.json',
    'dist/extension.js',
    'dist/webview/main.js',
    'dist/webview/style.css',
    'NOTICE',
    'THIRD_PARTY_LICENSES',
  ];
  for (const suffix of requiredSuffixes) {
    if (!hasEntry(suffix)) {
      errors.push(`missing VSIX entry: extension/${suffix}`);
    }
  }
  if (!hasEntry('LICENSE') && !hasEntry('LICENSE.txt')) {
    errors.push('missing VSIX entry: extension/LICENSE or LICENSE.txt');
  }
  if (!hasEntry('README.md') && !hasEntry('readme.md')) {
    errors.push('missing VSIX entry: extension/README.md');
  }
  const js = readVsixEntry(vsixPath, 'extension/dist/extension.js').toString('utf8');
  const reqCheck = assertNoBrokenRuntimeRequires(js);
  if (!reqCheck.ok) {
    errors.push(...reqCheck.errors);
  }
  return errors;
}

process.env.NODE_ENV = 'production';
const build = spawnSync(process.execPath, [path.join(packageRoot, 'scripts/build.mjs'), '--production'], {
  cwd: packageRoot,
  stdio: 'inherit',
});
if (build.status !== 0) {
  process.exit(build.status ?? 1);
}

const vsceBin = require.resolve('@vscode/vsce/vsce');
const vsce = spawnSync(process.execPath, [vsceBin, 'package', '--no-dependencies'], {
  cwd: packageRoot,
  stdio: 'inherit',
});
if (vsce.status !== 0) {
  process.exit(vsce.status ?? 1);
}

const pkg = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
let vsixPath = path.join(packageRoot, `jmix-navigator-startree-${pkg.version}.vsix`);
if (!exists(vsixPath)) {
  const matches = readdirSync(packageRoot).filter((f) => f.endsWith('.vsix'));
  if (matches.length === 1) {
    vsixPath = path.join(packageRoot, matches[0]);
  } else {
    console.error(`VSIX not found for ${pkg.name}`);
    process.exit(1);
  }
}

const errors = verifyStartreeVsix(vsixPath);
if (errors.length > 0) {
  console.error('StarTree VSIX verification failed:');
  for (const e of errors) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}
console.log(`StarTree VSIX OK: ${vsixPath}`);