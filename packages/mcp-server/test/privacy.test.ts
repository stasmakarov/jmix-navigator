import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { SCHEMA_VERSION } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../src/envelope.js';
import {
  containsWorkspaceRoot,
  redactWorkspaceRootInString,
  workspaceRootPrefixes,
} from '../src/privacy.js';
import { mcpToolSuccess } from '../src/tool-result.js';

describe('workspace path redaction', () => {
  const root = path.resolve('/agent/repos/jmix-composite-e2e');

  it('strips slash and backslash root variants', () => {
    const prefixes = workspaceRootPrefixes(root);
    const forward = root.replace(/\\/g, '/');
    const back = root.replace(/\//g, '\\');

    expect(redactWorkspaceRootInString(`${forward}/app/src/Foo.java`, prefixes)).toBe(
      'app/src/Foo.java',
    );
    expect(redactWorkspaceRootInString(`${back}\\app\\src\\Foo.java`, prefixes)).toBe(
      'app\\src\\Foo.java',
    );
    expect(redactWorkspaceRootInString(forward, prefixes)).toBe('.');
  });

  it('redacts absolute paths in tool results without throwing', () => {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: 'abc',
      truncated: false,
      stale: false,
      data: {
        message: `Config under ${root}/application.properties`,
        nested: [`${root}\\nested`],
      },
    });

    const result = mcpToolSuccess(
      envelope,
      `Notes: ${root}/docs/readme.md`,
      root,
    );

    const combined = JSON.stringify(result);
    expect(containsWorkspaceRoot(combined, root)).toBe(false);
    expect(combined).toContain('application.properties');
    expect(combined).toContain('docs/readme.md');
  });
});