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
  const client = new Client({ name: 'skills-test-client', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

function envelopeFromTool(result: { structuredContent?: unknown }) {
  expect(result.structuredContent).toBeDefined();
  return result.structuredContent as Record<string, unknown>;
}

function makeWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-mcp-skills-'));
  temps.push(dir);
  fs.cpSync(E2E_ROOT, dir, { recursive: true });
  return dir;
}

function writeFile(root: string, rel: string, content: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('MCP skills tools', () => {
  it('list_skills returns an empty list on a workspace with no skills', async () => {
    const client = await connectInMemory(E2E_ROOT);
    const result = await client.callTool({ name: 'list_skills', arguments: {} });
    expect(result.isError).toBeFalsy();
    const env = envelopeFromTool(result);
    expect(env.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);
    expect(env.coreSchemaVersion).toBe(SCHEMA_VERSION);
    expect(typeof env.modelRevision).toBe('string');
    expect(env.snapshotSource).toBe('disk');
    const data = env.data as { items: unknown[]; total: number; nextCursor: string | null };
    expect(data.items).toEqual([]);
    expect(data.total).toBe(0);
    expect(data.nextCursor).toBeNull();
    await client.close();
  });

  it('list_skills returns metadata only and filters by query', async () => {
    const root = makeWorkspace();
    writeFile(
      root,
      'skills/alpha-skill/SKILL.md',
      '---\nname: alpha-skill\ndescription: Alpha catalog entry\n---\n# Alpha\n\nFULL BODY MUST NOT APPEAR\n',
    );
    writeFile(root, 'skills/alpha-skill/reference/notes.md', 'helper notes\n');
    writeFile(
      root,
      '.cursor/skills/beta-skill/SKILL.md',
      '---\nname: beta-skill\ndescription: Beta catalog entry\n---\n# Beta\n\nOTHER BODY\n',
    );

    const client = await connectInMemory(root);
    const all = await client.callTool({ name: 'list_skills', arguments: {} });
    expect(all.isError).toBeFalsy();
    const allData = envelopeFromTool(all).data as {
      items: Array<Record<string, unknown>>;
      total: number;
    };
    expect(allData.total).toBe(2);
    expect(allData.items.map((item) => item.id)).toEqual(['alpha-skill', 'beta-skill']);
    for (const item of allData.items) {
      expect(item).not.toHaveProperty('content');
      expect(typeof item.path).toBe('string');
      expect(String(item.path).startsWith('/')).toBe(false);
      expect(item.provenance).toBeTruthy();
    }
    const listedJson = JSON.stringify(all);
    expect(listedJson).not.toContain('FULL BODY MUST NOT APPEAR');
    expect(listedJson).not.toContain('OTHER BODY');
    expect(containsWorkspaceRoot(listedJson, root)).toBe(false);

    const filtered = await client.callTool({
      name: 'list_skills',
      arguments: { query: 'ALPHA' },
    });
    const filteredData = envelopeFromTool(filtered).data as {
      items: Array<{ id: string; files: string[]; source: string }>;
    };
    expect(filteredData.items).toHaveLength(1);
    expect(filteredData.items[0]?.id).toBe('alpha-skill');
    expect(filteredData.items[0]?.source).toBe('skills');
    expect(filteredData.items[0]?.files).toEqual(['reference/notes.md']);
    await client.close();
  });

  it('load_skill returns SKILL.md body and helper files without absolute paths', async () => {
    const root = makeWorkspace();
    writeFile(
      root,
      'skills/alpha-skill/SKILL.md',
      '---\nname: alpha-skill\ndescription: Alpha catalog entry\n---\n# Alpha\n\nSkill body text.\n',
    );
    writeFile(root, 'skills/alpha-skill/reference/notes.md', 'helper notes\n');

    const client = await connectInMemory(root);
    const main = await client.callTool({
      name: 'load_skill',
      arguments: { id: 'alpha-skill' },
    });
    expect(main.isError).toBeFalsy();
    const mainEnv = envelopeFromTool(main);
    expect(mainEnv.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);
    const mainData = mainEnv.data as {
      id: string;
      file: string;
      content: string;
      path: string;
      truncated: boolean;
      availableFiles: string[];
    };
    expect(mainData.id).toBe('alpha-skill');
    expect(mainData.file).toBe('SKILL.md');
    expect(mainData.path).toBe('skills/alpha-skill/SKILL.md');
    expect(mainData.content).toContain('Skill body text.');
    expect(mainData.content).not.toContain('description: Alpha catalog entry');
    expect(mainData.truncated).toBe(false);
    expect(mainData.availableFiles).toContain('reference/notes.md');
    expect(containsWorkspaceRoot(JSON.stringify(main), root)).toBe(false);

    const helper = await client.callTool({
      name: 'load_skill',
      arguments: { id: 'alpha-skill', file: 'reference/notes.md' },
    });
    expect(helper.isError).toBeFalsy();
    const helperData = envelopeFromTool(helper).data as { file: string; content: string };
    expect(helperData.file).toBe('reference/notes.md');
    expect(helperData.content).toBe('helper notes\n');
    await client.close();
  });

  it('load_skill returns structured errors for unknown ids and path traversal', async () => {
    const root = makeWorkspace();
    writeFile(
      root,
      'skills/alpha-skill/SKILL.md',
      '---\nname: alpha-skill\ndescription: Alpha catalog entry\n---\n# Alpha\n',
    );
    writeFile(root, 'outside.md', 'do not leak\n');

    const client = await connectInMemory(root);
    const missing = await client.callTool({
      name: 'load_skill',
      arguments: { id: 'no-such-skill' },
    });
    expect(missing.isError).toBe(true);
    const missingData = envelopeFromTool(missing).data as {
      error: { code: string; message: string };
    };
    expect(missingData.error.code).toBe('NOT_FOUND');
    expect(containsWorkspaceRoot(JSON.stringify(missing), root)).toBe(false);

    const traversal = await client.callTool({
      name: 'load_skill',
      arguments: { id: 'alpha-skill', file: '../outside.md' },
    });
    expect(traversal.isError).toBe(true);
    const traversalData = envelopeFromTool(traversal).data as {
      error: { code: string };
    };
    expect(traversalData.error.code).toBe('INVALID_ARGUMENT');
    expect(JSON.stringify(traversal)).not.toContain('do not leak');
    expect(containsWorkspaceRoot(JSON.stringify(traversal), root)).toBe(false);
    await client.close();
  });
});
