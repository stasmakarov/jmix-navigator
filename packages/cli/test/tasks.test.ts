import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { runCli } from '../src/run-cli.js';
import { CLI_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';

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

function writeTask(dir: string, name: string, content: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), content, 'utf8');
}

function seedWorkspace(): string {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jmix-cli-tasks-'));
  const run = (args: string[]) =>
    execFileSync('git', args, { cwd: tmp, encoding: 'utf8' });
  run(['init']);
  run(['config', 'user.email', 't@example.com']);
  run(['config', 'user.name', 'Test']);
  run(['branch', '-M', 'main']);
  fs.writeFileSync(path.join(tmp, 'README.md'), 'seed\n', 'utf8');
  run(['add', 'README.md']);
  run(['commit', '-m', 'init']);

  run(['checkout', '-b', 'feature/open']);
  fs.writeFileSync(path.join(tmp, 'wip.txt'), 'wip\n', 'utf8');
  run(['add', 'wip.txt']);
  run(['commit', '-m', 'wip']);
  run(['checkout', 'main']);

  run(['checkout', '-b', 'feature/done']);
  fs.writeFileSync(path.join(tmp, 'done.txt'), 'done\n', 'utf8');
  run(['add', 'done.txt']);
  run(['commit', '-m', 'done']);
  run(['checkout', 'main']);
  run(['merge', 'feature/done']);
  run(['checkout', 'feature/open']);

  const cursorDir = path.join(tmp, 'cursor');
  writeTask(
    cursorDir,
    'open-task.md',
    `---
branch: feature/open
---
# Open task
## Итог
- [ ] tail item
`,
  );
  writeTask(
    cursorDir,
    'done-task.md',
    `---
branch: feature/done
---
# Done task
## Итог
- [x] shipped
`,
  );
  return tmp;
}

describe('tasks CLI', () => {
  it('lists tasks as Markdown by default', async () => {
    const root = seedWorkspace();
    const { io, stdout } = captureIo(root);
    const code = await runCli(['--root', root, 'tasks'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('# Задания');
    expect(out).toContain('open-task.md');
    expect(out).toContain('done-task.md');
  });

  it('filters with --open', async () => {
    const root = seedWorkspace();
    const { io, stdout } = captureIo(root);
    const code = await runCli(['--root', root, 'tasks', '--open'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('open-task.md');
    expect(out).not.toContain('done-task.md');
  });

  it('filters with --tails', async () => {
    const root = seedWorkspace();
    const { io, stdout } = captureIo(root);
    const code = await runCli(['--root', root, 'tasks', '--tails'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('open-task.md');
    expect(out).not.toContain('done-task.md');
    expect(out).toContain('tail item');
  });

  it('emits JSON envelope for tasks --json', async () => {
    const root = seedWorkspace();
    const { io, stdout } = captureIo(root);
    const code = await runCli(['--root', root, '--json', 'tasks'], io);
    expect(code).toBe(0);
    const envelope = JSON.parse(stdout()) as {
      schemaVersion: string;
      command: string;
      data: { tasks: Array<{ file: string }> };
    };
    expect(envelope.schemaVersion).toBe(CLI_ENVELOPE_SCHEMA_VERSION);
    expect(envelope.command).toBe('tasks');
    expect(envelope.data.tasks.length).toBeGreaterThan(0);
    expect(envelope.data.tasks.every((t) => !path.isAbsolute(t.file))).toBe(true);
  });

  it('tasks show prints one task', async () => {
    const root = seedWorkspace();
    const { io, stdout } = captureIo(root);
    const code = await runCli(['--root', root, 'tasks', 'show', 'open-task.md'], io);
    expect(code).toBe(0);
    const out = stdout();
    expect(out).toContain('Open task');
    expect(out).toContain('tail item');
  });

  it('tasks show exits 1 when file is missing', async () => {
    const root = seedWorkspace();
    const { io, stderr } = captureIo(root);
    const code = await runCli(['--root', root, 'tasks', 'show', 'nope-task.md'], io);
    expect(code).toBe(1);
    expect(stderr()).toContain('task file not found');
  });
});