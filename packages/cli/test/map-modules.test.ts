import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  analyzeModuleMap,
  renderModuleMapMermaid,
} from '@jmix-navigator/core';

import { runCli } from '../src/run-cli.js';
import { CLI_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';

const CORE_FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures',
);
const MM3A_ROOT = path.join(CORE_FIXTURES, 'jmix-multimodule-3a');

function captureIo(cwd: string) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const io = {
    stdout: (text: string) => stdout.push(text),
    stderr: (text: string) => stderr.push(text),
    cwd: () => cwd,
  };
  return {
    io,
    stdout: () => stdout.join(''),
    stderr: () => stderr.join(''),
  };
}

function workspaceWithStarterModule(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm3a-starter-'));
  fs.cpSync(MM3A_ROOT, dir, { recursive: true });
  const starterDir = path.join(dir, 'mm3-starter-pack');
  fs.mkdirSync(starterDir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'settings.gradle'),
    `rootProject.name = 'jmix-multimodule-3a'

includeBuild 'mm3-addon'
includeBuild 'mm3-app-primary'
include 'app-secondary'
include 'mm3-starter-pack'
`,
    'utf8',
  );
  fs.writeFileSync(
    path.join(starterDir, 'build.gradle'),
    `plugins { id 'java' }
archivesName = 'mm3-starter-pack'
dependencies {
    implementation 'com.example.tools:bridge-starter:1.0.0'
}
`,
    'utf8',
  );
  return dir;
}

describe('map modules CLI', () => {
  it('emits Markdown with Mermaid and summary tables by default', async () => {
    const { io, stdout } = captureIo(MM3A_ROOT);
    const code = await runCli(['--root', MM3A_ROOT, 'map', 'modules'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('# Jmix module map');
    expect(out).toContain('```mermaid');
    expect(out).toContain('flowchart BT');
    expect(out).toContain('## Builds');
    expect(out).toContain('## Modules');
    expect(out).toContain('## Conflicts — ambiguous, no winner');
    expect(out).toContain('## Boundary findings');
    expect(out).toContain('mm3-app-primary-app');
    expect(out).toContain('mismatched-bom-version');
    expect(out).toContain('core-imports-flowui');
    expect(out).not.toContain(path.resolve(MM3A_ROOT));
  });

  it('emits JSON envelope with map fields and mermaid', async () => {
    const { io, stdout } = captureIo(MM3A_ROOT);
    const code = await runCli(['--root', MM3A_ROOT, '--json', 'map', 'modules'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      schemaVersion: string;
      command: string;
      workspaceRoot: string;
      data: {
        builds: unknown[];
        modules: { name: string }[];
        edges: unknown[];
        couplings: unknown[];
        conflicts: unknown[];
        findings: unknown[];
        mermaid: string;
      };
    };
    expect(envelope.schemaVersion).toBe(CLI_ENVELOPE_SCHEMA_VERSION);
    expect(envelope.command).toBe('map');
    expect(envelope.workspaceRoot).toBe(path.resolve(MM3A_ROOT));
    expect(envelope.data.builds.length).toBeGreaterThan(0);
    expect(envelope.data.modules.some((m) => m.name === 'mm3-app-primary-app')).toBe(true);
    expect(envelope.data.edges.length).toBeGreaterThan(0);
    expect(envelope.data.couplings.length).toBeGreaterThan(0);
    expect(envelope.data.mermaid.startsWith('flowchart BT')).toBe(true);
    expect(JSON.stringify(envelope.data)).not.toContain(path.resolve(MM3A_ROOT));
  });

  it('honors --collapse-starters when a starter module is present', async () => {
    const root = workspaceWithStarterModule();
    try {
      const map = await analyzeModuleMap(root);
      expect(map.modules.some((m) => m.role === 'starter')).toBe(true);

      const full = renderModuleMapMermaid(map, { collapseStarters: false });
      const collapsed = renderModuleMapMermaid(map, { collapseStarters: true });
      expect(collapsed).not.toBe(full);
      expect(full).toContain('mm3-starter-pack');
      expect(collapsed).not.toContain('mm3-starter-pack');

      const { io, stdout } = captureIo(root);
      const code = await runCli(['--root', root, 'map', 'modules', '--collapse-starters'], io);
      expect(code).toBe(0);
      const mermaidBlock = stdout().split('```mermaid\n')[1]?.split('\n```')[0] ?? '';
      expect(`${mermaidBlock}\n`).toBe(collapsed);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('rejects unknown map modules flags', async () => {
    const { io, stderr } = captureIo(MM3A_ROOT);
    const code = await runCli(['--root', MM3A_ROOT, 'map', 'modules', '--wat'], io);
    expect(code).toBe(2);
    expect(stderr()).toContain('unknown option');
  });
});