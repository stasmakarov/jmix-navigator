import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { SCHEMA_VERSION } from '@jmix-navigator/core';

import { MCP_ENVELOPE_SCHEMA_VERSION } from '../src/constants.js';
import { containsWorkspaceRoot } from '../src/privacy.js';
import { createJmixNavigatorMcpServer } from '../src/server.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MM3A_ROOT = path.join(PKG_ROOT, '../core/test/fixtures/jmix-multimodule-3a');

async function connectInMemory(workspaceRoot: string): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createJmixNavigatorMcpServer(workspaceRoot);
  const client = new Client({ name: 'module-map-test-client', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

function envelopeFromTool(result: { structuredContent?: unknown }) {
  expect(result.structuredContent).toBeDefined();
  return result.structuredContent as Record<string, unknown>;
}

describe('get_module_map', () => {
  it('returns module map payload with mermaid and zero absolute path leaks', async () => {
    const client = await connectInMemory(MM3A_ROOT);
    const result = await client.callTool({ name: 'get_module_map', arguments: {} });
    expect(result.isError).toBeFalsy();

    const env = envelopeFromTool(result);
    expect(env.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);
    expect(env.coreSchemaVersion).toBe(SCHEMA_VERSION);
    expect(typeof env.modelRevision).toBe('string');

    const data = env.data as {
      modules: { name: string; directory: string }[];
      edges: { evidence: { file: string }[] }[];
      conflicts: unknown[];
      findings: unknown[];
      mermaid: string;
    };

    expect(data.modules.length).toBeGreaterThan(0);
    expect(data.edges.length).toBeGreaterThan(0);
    expect(data.mermaid.startsWith('flowchart BT')).toBe(true);
    for (const mod of data.modules) {
      expect(path.isAbsolute(mod.directory)).toBe(false);
    }
    for (const edge of data.edges) {
      for (const ev of edge.evidence) {
        expect(path.isAbsolute(ev.file)).toBe(false);
        expect(ev.file).not.toMatch(/\\/);
      }
    }

    const serialized = JSON.stringify(result);
    expect(containsWorkspaceRoot(serialized, MM3A_ROOT)).toBe(false);
    await client.close();
  });

  it('omits evidence when includeEvidence is false', async () => {
    const client = await connectInMemory(MM3A_ROOT);
    const result = await client.callTool({
      name: 'get_module_map',
      arguments: { includeEvidence: false },
    });
    const data = envelopeFromTool(result).data as {
      edges: { evidence: unknown[] }[];
      couplings: { evidence: unknown[] }[];
    };
    expect(data.edges.every((e) => e.evidence.length === 0)).toBe(true);
    expect(data.couplings.every((c) => c.evidence.length === 0)).toBe(true);
    await client.close();
  });

  it('omits mermaid when includeMermaid is false', async () => {
    const client = await connectInMemory(MM3A_ROOT);
    const result = await client.callTool({
      name: 'get_module_map',
      arguments: { includeMermaid: false },
    });
    const data = envelopeFromTool(result).data as Record<string, unknown>;
    expect(data).not.toHaveProperty('mermaid');
    await client.close();
  });
});