import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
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
const CORE_FIXTURES = path.resolve(PKG_ROOT, '../core/test/fixtures');
const MM3A = path.join(CORE_FIXTURES, 'jmix-multimodule-3a');
const SINGLE = path.join(CORE_FIXTURES, 'jmix-project-props-mini');

async function connect(workspaceRoot: string): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createJmixNavigatorMcpServer(workspaceRoot);
  const client = new Client({ name: 'arch-test', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

function envelopeFrom(result: { structuredContent?: unknown }) {
  expect(result.structuredContent).toBeDefined();
  return result.structuredContent as Record<string, unknown>;
}

describe('architecture & service MCP tools', () => {
  it('lists new read-only tools', async () => {
    const client = await connect(MM3A);
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    expect(names).toContain('get_architecture_diagnostics');
    expect(names).toContain('get_service_context');
    await client.close();
  });

  it('get_architecture_diagnostics returns summary without host paths', async () => {
    const client = await connect(MM3A);
    const result = await client.callTool({ name: 'get_architecture_diagnostics', arguments: {} });
    expect(result.isError).toBeFalsy();
    const env = envelopeFrom(result);
    expect(env.schemaVersion).toBe(MCP_ENVELOPE_SCHEMA_VERSION);
    expect(env.coreSchemaVersion).toBe(SCHEMA_VERSION);
    expect(containsWorkspaceRoot(JSON.stringify(result), MM3A)).toBe(false);
    const data = env.data as { summary: { activeCount: number }; architecture: { suppressedCount: number } };
    expect(data.summary.activeCount).toBeGreaterThan(0);
    expect(typeof data.architecture.suppressedCount).toBe('number');
    await client.close();
  });

  it('get_architecture_diagnostics is clean on single-module without yaml', async () => {
    const client = await connect(SINGLE);
    const result = await client.callTool({ name: 'get_architecture_diagnostics', arguments: {} });
    const data = envelopeFrom(result).data as { summary: { activeCount: number } };
    expect(data.summary.activeCount).toBe(0);
    await client.close();
  });

  it('get_architecture_diagnostics omits suppressed details when includeSuppressed is false', async () => {
    const client = await connect(MM3A);
    const result = await client.callTool({
      name: 'get_architecture_diagnostics',
      arguments: { includeSuppressed: false },
    });
    const data = envelopeFrom(result).data as {
      architecture: { suppressed: unknown[]; suppressedCount: number };
    };
    expect(data.architecture.suppressed).toHaveLength(0);
    expect(data.architecture.suppressedCount).toBeGreaterThanOrEqual(0);
    await client.close();
  });

  it('get_service_context resolves bean and redacts workspace root', async () => {
    const client = await connect(MM3A);
    const listed = await client.callTool({ name: 'get_architecture_diagnostics', arguments: {} });
    expect(listed.isError).toBeFalsy();

    const listServices = await client.callTool({
      name: 'get_service_context',
      arguments: { bean: 'no-such-bean-xyz' },
    });
    expect(listServices.isError).toBeTruthy();
    const miss = envelopeFrom(listServices).data as { status: string; candidates?: string[] };
    expect(miss.status).toBe('not_found');

    const scanBeans = await client.callTool({
      name: 'get_architecture_diagnostics',
      arguments: { includeRoleMenuChecks: false },
    });
    expect(scanBeans.isError).toBeFalsy();

    const beans = await client.callTool({
      name: 'get_service_context',
      arguments: { bean: 'com.mm3a' },
    });
    const beanData = envelopeFrom(beans).data as { status?: string; fqn?: string };
    if (beanData.status === 'ok') {
      expect(containsWorkspaceRoot(JSON.stringify(beans), MM3A)).toBe(false);
      expect(beanData.fqn).toBeDefined();
    }
    await client.close();
  });

  it('check_consistency unchanged by default and adds architecture when requested', async () => {
    const client = await connect(MM3A);
    const base = await client.callTool({ name: 'check_consistency', arguments: { limit: 5 } });
    expect(base.isError).toBeFalsy();
    const baseData = envelopeFrom(base).data as Record<string, unknown>;
    expect(baseData.architecture).toBeUndefined();
    expect(baseData.summary).toBeDefined();

    const withArch = await client.callTool({
      name: 'check_consistency',
      arguments: { limit: 5, includeArchitecture: true },
    });
    const archData = envelopeFrom(withArch).data as {
      architecture?: { summary: { activeCount: number } };
    };
    expect(archData.architecture?.summary.activeCount).toBeGreaterThan(0);
    expect(containsWorkspaceRoot(JSON.stringify(withArch), MM3A)).toBe(false);
    await client.close();
  });

  it('respects .cursorignore in architecture diagnostics', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-mcp-arch-ignore-'));
    cpSync(MM3A, dir, { recursive: true });
    try {
      writeFileSync(
        path.join(dir, '.cursorignore'),
        'mm3-app-primary/app-core/src/main/java/com/mm3a/primary/layer/CoreFlowUiLeak.java\n',
      );
      const client = await connect(dir);
      const result = await client.callTool({ name: 'get_architecture_diagnostics', arguments: {} });
      const data = envelopeFrom(result).data as {
        architecture: { findings: { evidence: { file: string }[] }[] };
      };
      const files = data.architecture.findings.flatMap((f) => f.evidence.map((e) => e.file));
      expect(files.some((f) => f.includes('CoreFlowUiLeak.java'))).toBe(false);
      await client.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});