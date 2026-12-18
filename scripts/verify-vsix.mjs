/**
 * Verify a jmix-navigator VSIX contains only allowed paths (no src/, test/, etc.).
 * Invoked via `node scripts/verify-vsix.mjs` (no shebang: Vitest imports this on Windows).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const vscodePkg = path.join(repoRoot, 'packages/vscode');

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;

/**
 * List zip entry names by reading the central directory (no `unzip` binary,
 * which is not available on Windows runners).
 * @param {string} vsixPath
 */
export function listVsixEntryNames(vsixPath) {
  const buf = readFileSync(vsixPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error(`Not a zip archive (no end of central directory): ${vsixPath}`);
  }
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) {
    throw new Error(`ZIP64 archives are not supported: ${vsixPath}`);
  }
  const names = [];
  for (let n = 0; n < count; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== CD_SIG) {
      throw new Error(`Corrupt zip central directory in ${vsixPath}`);
    }
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    names.push(buf.toString('utf8', offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return names;
}

const FORBIDDEN_PATTERNS = [
  /\/src\//,
  /\/test\//,
  /\/scripts\//,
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

function main() {
  const arg = process.argv[2];
  const vsixPath = resolveVsixPath(arg);
  const entries = listVsixEntryNames(vsixPath);
  const result = verifyVsixEntries(entries);

  console.log(`VSIX: ${vsixPath}`);
  console.log(`Entries (${entries.length}):`);
  for (const e of entries.sort()) {
    console.log(`  ${e}`);
  }

  if (!result.ok) {
    console.error('\nVerification failed:');
    for (const err of result.errors) {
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