/* global process, console */
import * as esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile, mkdir, rm, writeFile, readdir } from 'node:fs/promises';
import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(packageRoot, '../..');
const coreDist = path.join(repoRoot, 'packages/core/dist/index.js');
const outdir = path.join(packageRoot, 'dist');
const webviewOut = path.join(outdir, 'webview');

await mkdir(outdir, { recursive: true });

// Production (packaged) builds omit source maps: they are ~6 MB and not needed by users.
const production =
  process.env.NODE_ENV === 'production' || process.argv.includes('--production');

await mkdir(webviewOut, { recursive: true });

if (production) {
  // Drop stale source maps from earlier dev builds so they are not packaged.
  await rm(path.join(outdir, 'extension.js.map'), { force: true });
  await rm(path.join(outdir, 'mcp-server', 'cli.js.map'), { force: true });
  for (const name of await readdir(webviewOut).catch(() => [])) {
    if (name.endsWith('.map')) {
      await rm(path.join(webviewOut, name), { force: true });
    }
  }
}

await esbuild.build({
  entryPoints: [path.join(packageRoot, 'src/extension.ts')],
  bundle: true,
  outfile: path.join(outdir, 'extension.js'),
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  // Prefer ESM "module" entry (e.g. jsonc-parser lib/esm) over UMD wrappers that
  // leave dynamic require("./impl/...") calls unbundled in the VSIX.
  mainFields: ['module', 'main'],
  sourcemap: production ? false : true,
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
  format: 'cjs',
  banner: {
    js: 'var __jmix_import_meta_url = require("url").pathToFileURL(__filename).href;',
  },
  define: {
    'import.meta.url': '__jmix_import_meta_url',
  },
  platform: 'node',
  sourcemap: production ? false : true,
  minify: production,
  target: 'node20',
  // No shebang banner: packages/mcp-server/src/cli.ts already starts with one,
  // and a second `#!` line is a SyntaxError for Node.
  alias: {
    '@jmix-navigator/core': coreDist,
  },
});

await mkdir(path.join(packageRoot, 'types'), { recursive: true });
await rm(path.join(packageRoot, 'types', 'api'), { recursive: true, force: true });
await rm(path.join(outdir, 'api'), { recursive: true, force: true });

const tscBin = require.resolve('typescript/bin/tsc');
const tscApi = spawnSync(process.execPath, [tscBin, '-p', 'tsconfig.api.json'], {
  cwd: packageRoot,
  stdio: 'inherit',
});
if (tscApi.error) {
  console.error(tscApi.error);
  process.exit(1);
}
if (tscApi.status !== 0) {
  process.exit(tscApi.status ?? 1);
}

await esbuild.build({
  entryPoints: [path.join(packageRoot, 'src/phase4/table-lens/webview/main.ts')],
  bundle: true,
  outfile: path.join(webviewOut, 'tablelens.js'),
  format: 'iife',
  platform: 'browser',
  sourcemap: !production,
  minify: production,
  target: 'es2022',
});

const tablelensCssCandidates = [
  path.join(packageRoot, 'node_modules', '@digitilius', 'tablelens', 'dist', 'style.css'),
  path.join(repoRoot, 'node_modules', '@digitilius', 'tablelens', 'dist', 'style.css'),
];
const tablelensCssPath =
  tablelensCssCandidates.find((p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  }) ?? tablelensCssCandidates[0];
const tablelensCss = await readFile(tablelensCssPath, 'utf8');
const panelCss = await readFile(
  path.join(packageRoot, 'src/phase4/table-lens/webview/panel.css'),
  'utf8',
);
await writeFile(path.join(webviewOut, 'tablelens.css'), `${tablelensCss}\n${panelCss}`, 'utf8');