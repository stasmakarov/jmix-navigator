/* global process */
import * as esbuild from 'esbuild';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(packageRoot, '../..');
const outdir = path.join(packageRoot, 'dist');
const webviewOut = path.join(outdir, 'webview');

const production =
  process.env.NODE_ENV === 'production' || process.argv.includes('--production');

await mkdir(webviewOut, { recursive: true });

if (production) {
  await rm(path.join(outdir, 'extension.js.map'), { force: true });
  await rm(path.join(webviewOut, 'main.js.map'), { force: true });
}

await esbuild.build({
  entryPoints: [path.join(packageRoot, 'src/extension.ts')],
  bundle: true,
  outfile: path.join(outdir, 'extension.js'),
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  sourcemap: !production,
  minify: production,
  target: 'node20',
});

await esbuild.build({
  entryPoints: [path.join(packageRoot, 'src/webview/main.ts')],
  bundle: true,
  outfile: path.join(webviewOut, 'main.js'),
  format: 'iife',
  platform: 'browser',
  sourcemap: !production,
  minify: production,
  target: 'es2022',
});

const poincareCssCandidates = [
  path.join(packageRoot, 'node_modules', '@digitilius', 'poincare', 'dist', 'style.css'),
  path.join(repoRoot, 'node_modules', '@digitilius', 'poincare', 'dist', 'style.css'),
];
const poincareCssPath =
  poincareCssCandidates.find((p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  }) ?? poincareCssCandidates[0];
const poincareCss = await readFile(poincareCssPath, 'utf8');
const panelCss = await readFile(path.join(packageRoot, 'src/webview/panel.css'), 'utf8');
await writeFile(path.join(webviewOut, 'style.css'), `${poincareCss}\n${panelCss}`, 'utf8');