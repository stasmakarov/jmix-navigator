/* global process */
import * as esbuild from 'esbuild';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(packageRoot, '../..');
const coreDist = path.join(repoRoot, 'packages/core/dist/index.js');
const outdir = path.join(packageRoot, 'dist');

await mkdir(outdir, { recursive: true });

const production =
  process.env.NODE_ENV === 'production' || process.argv.includes('--production');

await esbuild.build({
  entryPoints: [path.join(packageRoot, 'src/extension.ts')],
  bundle: true,
  outfile: path.join(outdir, 'extension.js'),
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  sourcemap: true,
  minify: production,
  target: 'node20',
  alias: {
    '@jmix-navigator/core': coreDist,
  },
});

const mcpOutdir = path.join(outdir, 'mcp-server');
await mkdir(mcpOutdir, { recursive: true });

const mcpEntry = path.join(repoRoot, 'packages/mcp-server/src/cli.ts');
await esbuild.build({
  entryPoints: [mcpEntry],
  bundle: true,
  outfile: path.join(mcpOutdir, 'cli.js'),
  format: 'esm',
  platform: 'node',
  sourcemap: true,
  minify: production,
  target: 'node20',
  // No shebang banner: packages/mcp-server/src/cli.ts already starts with one,
  // and a second `#!` line is a SyntaxError for Node.
  alias: {
    '@jmix-navigator/core': coreDist,
  },
});