import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@jmix-navigator/core': path.join(repoRoot, 'packages/core/dist/index.js'),
      vscode: path.join(__dirname, 'test/stubs/vscode.ts'),
    },
  },
});