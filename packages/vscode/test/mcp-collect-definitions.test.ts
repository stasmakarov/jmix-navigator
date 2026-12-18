import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type * as vscode from 'vscode';

import { resolveMcpNodeCommand } from '../src/mcp/node-command.js';

vi.mock('../src/mcp/jmix-workspace.js', () => ({
  filterJmixWorkspaceFolders: async (folders: readonly vscode.WorkspaceFolder[] | undefined) =>
    folders ?? [],
}));

describe('collectMcpStdioDefinitions', () => {
  it('builds one stdio definition per Jmix folder', async () => {
    const { collectMcpStdioDefinitions } = await import('../src/mcp/collect-definitions.js');
    const extPath = '/extensions/stasmakarov.jmix-navigator-0.1.0';
    const folder: vscode.WorkspaceFolder = {
      uri: { fsPath: '/projects/my-jmix' } as vscode.Uri,
      name: 'my-jmix',
      index: 0,
    };
    const defs = await collectMcpStdioDefinitions(extPath, '0.1.0', [folder]);
    expect(defs).toHaveLength(1);
    const def = defs[0]!;
    expect(def.label).toBe('Jmix Navigator');
    expect(def.command).toBe(resolveMcpNodeCommand());
    expect(def.args[0]).toBe(path.join(extPath, 'dist', 'mcp-server', 'cli.js'));
    expect(def.args).toEqual([
      path.join(extPath, 'dist', 'mcp-server', 'cli.js'),
      '--workspace',
      '/projects/my-jmix',
    ]);
    expect(def.version).toBe('0.1.0');
  });

  it('labels multi-root folders distinctly', async () => {
    const { mcpServerLabelForFolder } = await import('../src/mcp/vscode-definition.js');
    const folder = { name: 'app-a' } as vscode.WorkspaceFolder;
    expect(mcpServerLabelForFolder(folder, 2)).toBe('Jmix Navigator (app-a)');
    expect(mcpServerLabelForFolder(folder, 1)).toBe('Jmix Navigator');
  });
});