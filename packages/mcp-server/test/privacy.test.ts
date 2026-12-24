import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { SCHEMA_VERSION } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../src/envelope.js';
import {
  containsWorkspaceRoot,
  redactWorkspacePaths,
  redactWorkspaceRootInString,
  workspaceRootPrefixes,
} from '../src/privacy.js';
import { mcpToolSuccess } from '../src/tool-result.js';

describe('workspace path redaction', () => {
  const root = path.resolve('/agent/repos/jmix-composite-e2e');
  /** Use a resolved path so inputs match workspaceRootBases on Windows and Unix. */
  const tmpWs = path.join(os.tmpdir(), 'jmix-navigator-privacy-ws');

  it('redacts multiple occurrences in one string (repro)', () => {
    const input = `a ${tmpWs}/x.java and ${tmpWs}/y.xml; root ${tmpWs} end`;
    expect(redactWorkspacePaths(input, tmpWs)).toBe('a x.java and y.xml; root . end');
    expect(containsWorkspaceRoot(redactWorkspacePaths(input, tmpWs), tmpWs)).toBe(false);
  });

  it('does not redact a non-boundary prefix like /tmp/wsother', () => {
    const input = `${tmpWs}other/z.java`;
    expect(redactWorkspacePaths(input, tmpWs)).toBe(input);
    expect(containsWorkspaceRoot(input, tmpWs)).toBe(false);
  });

  it('replaces bare root mid-sentence with "."', () => {
    expect(redactWorkspacePaths(`see ${tmpWs} for files`, tmpWs)).toBe('see . for files');
    expect(redactWorkspacePaths(`root ${tmpWs}`, tmpWs)).toBe('root .');
  });

  it('redacts bare workspace root before closing quotes in error messages', () => {
    const quoted = `Unknown entity: "${tmpWs}"`;
    const singleQuoted = `Unknown entity: '${tmpWs}'`;
    expect(redactWorkspacePaths(quoted, tmpWs)).toBe('Unknown entity: "."');
    expect(redactWorkspacePaths(singleQuoted, tmpWs)).toBe("Unknown entity: '.'");
    expect(containsWorkspaceRoot(redactWorkspacePaths(quoted, tmpWs), tmpWs)).toBe(false);
  });

  it('strips slash and backslash root variants (prefix + one separator)', () => {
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

  it('redacts several Markdown root/path:line links', () => {
    const md = [
      `File [\`Ticket.java\`](${tmpWs}/app/src/Ticket.java:10)`,
      `and [\`Order.xml\`](${tmpWs}/views/Order.xml:3).`,
    ].join(' ');
    const out = redactWorkspacePaths(md, tmpWs);
    expect(out).toContain('app/src/Ticket.java:10');
    expect(out).toContain('views/Order.xml:3');
    expect(containsWorkspaceRoot(out, tmpWs)).toBe(false);
  });

  it('redacts absolute paths in tool results without throwing', () => {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: 'abc',
      truncated: false,
      stale: false,
      data: {
        message: `Config under ${root}/application.properties and ${root}/other.properties`,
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
    expect(combined).toContain('other.properties');
    expect(combined).toContain('docs/readme.md');
  });
});