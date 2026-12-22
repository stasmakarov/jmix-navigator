import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { SCHEMA_VERSION } from '@jmix-navigator/core';

import { MCP_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';
import { containsWorkspaceRoot } from '../src/privacy.js';
import { createJmixNavigatorMcpServer } from '../src/server.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const E2E_ROOT = path.join(CORE_FIXTURES, 'jmix-composite-e2e');

const temps: string[] = [];

async function connectInMemory(workspaceRoot: string): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createJmixNavigatorMcpServer(workspaceRoot);
  const client = new Client({ name: 'tasks-test-client', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

function envelopeFromTool(result: { structuredContent?: unknown }) {
  expect(result.structuredContent).toBeDefined();
  return result.structuredContent as Record<string, unknown>;
}

function makeTaskWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-mcp-tasks-'));
  temps.push(dir);
  return dir;
}

function writeTask(root: string, rel: string, content: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('MCP task journal tools', () => {
  it('list_tasks returns empty list when no tasks directory exists', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({ name: 'list_tasks', arguments: {} });
    expect(result.isError).toBeFalsy();
    const env = envelopeFromTool(result);
    expect(env.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);
    expect(env.coreSchemaVersion).toBe(SCHEMA_VERSION);
    const data = env.data as { tasksDir: string; items: unknown[]; total: number };
    expect(data.tasksDir).toBe('cursor');
    expect(data.items).toEqual([]);
    expect(data.total).toBe(0);
    expect(containsWorkspaceRoot(JSON.stringify(result), E2E_ROOT)).toBe(false);
    await client.close();
  });

  it('list_tasks filters by status, openOnly, and paginates', async () => {
    const root = makeTaskWorkspace();
    writeTask(root, 'cursor/todo-task.md', `---\nbranch: feature/missing\n---\n# Todo\n`);
    writeTask(root, 'cursor/hold-task.md', `---\nbranch: feature/h\nstatus: hold\n---\n# Hold\n`);
    writeTask(
      root,
      'cursor/done-task.md',
      `---\nbranch: feature/done\n---\n# Done\n## Итог\nPR: https://x/y/pull/2\n- [x] ok\n`,
    );
    writeTask(root, 'cursor/drop-task.md', `---\nbranch: feature/d\nstatus: dropped\n---\n# Drop\n`);

    const client = await connectInMemory(root);
    const openOnly = await client.callTool({
      name: 'list_tasks',
      arguments: { openOnly: true },
    });
    expect(openOnly.isError).toBeFalsy();
    const openData = envelopeFromTool(openOnly).data as {
      items: Array<{ file: string; status: string }>;
      total: number;
    };
    expect(openData.total).toBe(3);
    expect(openData.items.every((t) => t.status !== 'done' && t.status !== 'dropped')).toBe(true);
    expect(openData.items.some((t) => t.file.endsWith('drop-task.md'))).toBe(false);

    const holdOnly = await client.callTool({
      name: 'list_tasks',
      arguments: { status: 'hold' },
    });
    const holdData = envelopeFromTool(holdOnly).data as { items: Array<{ file: string }> };
    expect(holdData.items).toHaveLength(1);
    expect(holdData.items[0]?.file).toBe('cursor/hold-task.md');

    const droppedOnly = await client.callTool({
      name: 'list_tasks',
      arguments: { status: 'dropped' },
    });
    const droppedData = envelopeFromTool(droppedOnly).data as {
      items: Array<{ file: string }>;
      total: number;
    };
    expect(droppedData.total).toBe(1);
    expect(droppedData.items[0]?.file).toBe('cursor/drop-task.md');

    writeTask(root, 'cursor/page-a.md', `---\nbranch: feature/a\n---\n# A\n`);
    writeTask(root, 'cursor/page-b.md', `---\nbranch: feature/b\n---\n# B\n`);
    writeTask(root, 'cursor/page-c.md', `---\nbranch: feature/c\n---\n# C\n`);

    const page1 = await client.callTool({
      name: 'list_tasks',
      arguments: { limit: 2 },
    });
    const p1 = envelopeFromTool(page1).data as {
      items: Array<{ file: string }>;
      total: number;
      nextCursor: string | null;
    };
    expect(p1.items).toHaveLength(2);
    expect(p1.total).toBeGreaterThan(2);
    expect(p1.nextCursor).toBeTruthy();
    expect(envelopeFromTool(page1).truncated).toBe(true);

    const page2 = await client.callTool({
      name: 'list_tasks',
      arguments: { limit: 2, cursor: p1.nextCursor! },
    });
    const p2 = envelopeFromTool(page2).data as { items: unknown[]; nextCursor: string | null };
    expect(p2.items.length).toBeGreaterThan(0);

    const badCursor = await client.callTool({
      name: 'list_tasks',
      arguments: { cursor: p1.nextCursor!, status: 'todo' },
    });
    expect(badCursor.isError).toBe(true);

    const badStatus = await client.callTool({
      name: 'list_tasks',
      arguments: { status: 'not-a-status' },
    });
    expect(badStatus.isError).toBe(true);

    for (const payload of [openOnly, holdOnly, droppedOnly, page1, page2]) {
      expect(containsWorkspaceRoot(JSON.stringify(payload), root)).toBe(false);
      const items = (envelopeFromTool(payload).data as { items: Array<{ file: string }> }).items;
      for (const item of items) {
        expect(item.file.startsWith('/')).toBe(false);
        expect(item.file).toMatch(/^cursor\//);
      }
    }

    await client.close();
  });

  it('get_task returns outcome, chain, and git facts', async () => {
    const root = makeTaskWorkspace();
    writeTask(
      root,
      'cursor/root-task.md',
      `---
branch: feature/root
---
# Root
`,
    );
    writeTask(
      root,
      'cursor/child-task.md',
      `---
branch: feature/child
parent: root-task.md
---
# Child

## Итог
PR: https://github.com/o/r/pull/1
Коммиты: abcdef1
- [x] shipped
- [ ] tail left
`,
    );

    const client = await connectInMemory(root);
    const result = await client.callTool({
      name: 'get_task',
      arguments: { file: 'child-task.md' },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      task: {
        file: string;
        status: string;
        branch: string | null;
        outcome: {
          prUrls: string[];
          commitHashes: string[];
          checked: Array<{ line: number; text: string }>;
          openTails: Array<{ line: number; text: string }>;
        };
        git: { changedFiles: string[] } | null;
      };
      chain: { rootFile: string; files: string[] } | null;
    };
    expect(data.task.file).toBe('cursor/child-task.md');
    expect(data.task.outcome.prUrls).toEqual(['https://github.com/o/r/pull/1']);
    expect(data.task.outcome.commitHashes).toEqual(['abcdef1']);
    expect(data.task.outcome.checked[0]?.text).toBe('shipped');
    expect(data.task.outcome.openTails[0]?.text).toBe('tail left');
    expect(data.task.outcome.checked[0]?.line).toBeGreaterThan(0);
    expect(data.chain?.rootFile).toBe('cursor/root-task.md');
    expect(data.chain?.files).toContain('cursor/child-task.md');
    expect(containsWorkspaceRoot(JSON.stringify(result), root)).toBe(false);
    await client.close();
  });

  it('get_task returns structured errors for missing, traversal, and ignored files', async () => {
    const root = makeTaskWorkspace();
    writeTask(root, 'cursor/visible-task.md', `---\nbranch: feature/v\n---\n# Visible\n`);
    writeTask(root, 'cursor/secret-task.md', `---\nbranch: feature/s\n---\n# Secret\n`);
    fs.writeFileSync(path.join(root, '.cursorignore'), 'cursor/secret-task.md\n', 'utf8');

    const client = await connectInMemory(root);

    const missing = await client.callTool({
      name: 'get_task',
      arguments: { file: 'nope-task.md' },
    });
    expect(missing.isError).toBe(true);
    const missingData = envelopeFromTool(missing).data as {
      error: { code: string; message: string };
    };
    expect(missingData.error.code).toBe('NOT_FOUND');

    const traversal = await client.callTool({
      name: 'get_task',
      arguments: { file: '../package.json' },
    });
    expect(traversal.isError).toBe(true);
    const travData = envelopeFromTool(traversal).data as { error: { code: string } };
    expect(travData.error.code).toBe('INVALID_ARGUMENT');

    const excluded = await client.callTool({
      name: 'get_task',
      arguments: { file: 'secret-task.md' },
    });
    expect(excluded.isError).toBe(true);
    const exData = envelopeFromTool(excluded).data as { error: { code: string } };
    expect(exData.error.code).toBe('EXCLUDED');

    expect(containsWorkspaceRoot(JSON.stringify(missing), root)).toBe(false);
    await client.close();
  });

  it('list_task_tails returns flat open checklist items with pagination', async () => {
    const root = makeTaskWorkspace();
    writeTask(
      root,
      'cursor/t-task.md',
      `---\nbranch: feature/t\n---\n# T\n## Итог\n- [ ] one\n- [ ] two\n`,
    );
    writeTask(
      root,
      'cursor/done-task.md',
      `---\nbranch: feature/d\n---\n# D\n## Итог\n- [x] done\n`,
    );

    const client = await connectInMemory(root);
    const all = await client.callTool({ name: 'list_task_tails', arguments: {} });
    expect(all.isError).toBeFalsy();
    const data = envelopeFromTool(all).data as {
      items: Array<{ file: string; title: string; line: number; text: string }>;
      total: number;
    };
    expect(data.total).toBe(2);
    expect(data.items.map((t) => t.text).sort()).toEqual(['one', 'two']);
    expect(data.items.every((t) => t.file === 'cursor/t-task.md')).toBe(true);

    const page = await client.callTool({
      name: 'list_task_tails',
      arguments: { limit: 1 },
    });
    const paged = envelopeFromTool(page).data as {
      items: unknown[];
      nextCursor: string | null;
    };
    expect(paged.items).toHaveLength(1);
    expect(paged.nextCursor).toBeTruthy();

    expect(containsWorkspaceRoot(JSON.stringify(all), root)).toBe(false);
    await client.close();
  });

  it('rejects unsafe tasks dir without echoing absolute paths', async () => {
    const root = makeTaskWorkspace();
    const client = await connectInMemory(root);
    const cases = ['/etc', '/tmp/outside', '../outside', 'cursor/../journal'] as const;

    for (const dir of cases) {
      const result = await client.callTool({ name: 'list_tasks', arguments: { dir } });
      expect(result.isError).toBe(true);
      const raw = JSON.stringify(result);
      expect(raw).toContain('INVALID_ARGUMENT');
      expect(raw).not.toContain('/etc');
      expect(raw).not.toContain('/tmp/outside');
      expect(raw).not.toContain('../outside');
      expect(raw).not.toContain('cursor/../journal');
      const data = envelopeFromTool(result).data as { tasksDir: string };
      expect(data.tasksDir).not.toBe(dir);
      expect(data.tasksDir.startsWith('/')).toBe(false);
    }

    const getWithBadDir = await client.callTool({
      name: 'get_task',
      arguments: { dir: '/etc', file: 'any-task.md' },
    });
    expect(getWithBadDir.isError).toBe(true);
    expect(JSON.stringify(getWithBadDir)).not.toContain('/etc');

    await client.close();
  });

  it('normalizes valid tasks dir to workspace-relative POSIX', async () => {
    const root = makeTaskWorkspace();
    writeTask(root, 'journal/alpha-task.md', `---\nbranch: feature/a\n---\n# Alpha\n`);
    const client = await connectInMemory(root);
    const result = await client.callTool({
      name: 'list_tasks',
      arguments: { dir: './journal/' },
    });
    expect(result.isError).toBeFalsy();
    const data = envelopeFromTool(result).data as {
      tasksDir: string;
      items: Array<{ file: string }>;
    };
    expect(data.tasksDir).toBe('journal');
    expect(data.items[0]?.file).toBe('journal/alpha-task.md');
    await client.close();
  });

  it('get_task omits file from INVALID_ARGUMENT payload for absolute paths', async () => {
    const root = makeTaskWorkspace();
    const absFile = path.join(root, 'cursor', 'evil-task.md');
    const client = await connectInMemory(root);
    const result = await client.callTool({
      name: 'get_task',
      arguments: { file: absFile },
    });
    expect(result.isError).toBe(true);
    const data = envelopeFromTool(result).data as { file?: string; error: { code: string } };
    expect(data.error.code).toBe('INVALID_ARGUMENT');
    expect(data.file).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain(absFile);
    expect(containsWorkspaceRoot(JSON.stringify(result), root)).toBe(false);
    await client.close();
  });
});