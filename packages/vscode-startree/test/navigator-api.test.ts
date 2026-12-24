import { describe, expect, it, vi } from 'vitest';

import * as vscode from 'vscode';

import { resolveJmixNavigatorApi } from '../src/navigator-api.js';

describe('JmixNavigatorApi integration', () => {
  it('returns undefined when main extension is missing', async () => {
    const api = await resolveJmixNavigatorApi();
    expect(api).toBeUndefined();
  });

  it('activates and returns exports when extension is present', async () => {
    const mockApi = {
      apiVersion: 1 as const,
      extensionVersion: '0.1.0',
      getWorkspaceRoot: () => '/ws',
      getFocusGraph: vi.fn(async () => undefined),
      listFocusCandidates: vi.fn(async () => []),
      onDidRefreshModel: { dispose: () => undefined } as never,
    };
    vi.spyOn(vscode.extensions, 'getExtension').mockReturnValue({
      id: 'stasmakarov.jmix-navigator',
      isActive: true,
      activate: async () => undefined,
      exports: mockApi,
    } as never);
    const api = await resolveJmixNavigatorApi();
    expect(api).toBe(mockApi);
  });

  it('rejects incompatible apiVersion', async () => {
    vi.spyOn(vscode.extensions, 'getExtension').mockReturnValue({
      isActive: true,
      activate: async () => undefined,
      exports: { apiVersion: 99 },
    } as never);
    const api = await resolveJmixNavigatorApi();
    expect(api).toBeUndefined();
  });
});