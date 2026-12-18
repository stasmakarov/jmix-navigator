import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildMapData,
  formatGradleModuleBullet,
  formatMapMarkdown,
  scanProject,
} from '../src/index.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);

describe('map data', () => {
  it('includes project properties and counts', async () => {
    const scan = await scanProject(E2E_ROOT);
    const data = buildMapData(scan, E2E_ROOT);

    expect(data.projectName).toBeTruthy();
    expect(data.jmix.detected).toBe(true);
    expect(data.counts.entities).toBeGreaterThan(0);
    expect(data.gradleModules.length).toBeGreaterThan(0);
    expect(data.refreshCommands).toContain('jmix-navigator summary --json');

    const md = formatMapMarkdown(data);
    expect(md).toContain('# Jmix project map');
    expect(md).toContain('## Counts');
    expect(md).toContain('jmix-navigator context entity');
    expect(md).not.toContain(E2E_ROOT);
    expect(md).not.toContain('**Workspace:**');
    expect(data).not.toHaveProperty('workspaceRoot');
    expect(JSON.stringify(data)).not.toContain(E2E_ROOT);

    const rootMod = data.gradleModules.find((m) => m.name === 'root');
    expect(rootMod).toBeDefined();
    expect(rootMod!.projectPath).toBeUndefined();
    expect(formatGradleModuleBullet(rootMod!)).toBe('- **root**');

    const commonMod = data.gradleModules.find((m) => m.name === 'app-common-root');
    expect(commonMod?.directory).toBe('app-common');
    expect(formatGradleModuleBullet(commonMod!)).toBe('- **app-common-root** — app-common');
  });
});