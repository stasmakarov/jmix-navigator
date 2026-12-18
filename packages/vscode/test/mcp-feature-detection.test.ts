import { afterEach, describe, expect, it, vi } from 'vitest';

describe('MCP feature detection', () => {
  afterEach(() => {
    vi.resetModules();
  });

  it('prefers Cursor extension API when present', async () => {
    vi.doMock('vscode', () => ({
      lm: {
        registerMcpServerDefinitionProvider: () => ({ dispose: () => undefined }),
      },
      cursor: {
        mcp: {
          registerServer: () => undefined,
          unregisterServer: () => undefined,
        },
      },
    }));
    const { shouldUseCursorMcpExtensionApi, shouldUseVsCodeMcpDefinitionProvider } = await import(
      '../src/mcp/feature-detection.js'
    );
    expect(shouldUseCursorMcpExtensionApi()).toBe(true);
    expect(shouldUseVsCodeMcpDefinitionProvider()).toBe(false);
  });

  it('uses VS Code provider when Cursor API is absent', async () => {
    vi.doMock('vscode', () => ({
      lm: {
        registerMcpServerDefinitionProvider: () => ({ dispose: () => undefined }),
      },
      cursor: undefined,
    }));
    const { shouldUseCursorMcpExtensionApi, shouldUseVsCodeMcpDefinitionProvider } = await import(
      '../src/mcp/feature-detection.js'
    );
    expect(shouldUseCursorMcpExtensionApi()).toBe(false);
    expect(shouldUseVsCodeMcpDefinitionProvider()).toBe(true);
  });

  it('falls back safely when no MCP APIs exist', async () => {
    vi.doMock('vscode', () => ({
      lm: {},
      cursor: undefined,
    }));
    const { hasVsCodeMcpDefinitionProviderApi, shouldUseVsCodeMcpDefinitionProvider } =
      await import('../src/mcp/feature-detection.js');
    expect(hasVsCodeMcpDefinitionProviderApi()).toBe(false);
    expect(shouldUseVsCodeMcpDefinitionProvider()).toBe(false);
  });

  it('does not crash when vscode.lm is missing (VS Code < 1.90)', async () => {
    vi.doMock('vscode', () => ({
      lm: undefined,
      cursor: undefined,
    }));
    const { hasVsCodeMcpDefinitionProviderApi, shouldUseVsCodeMcpDefinitionProvider } =
      await import('../src/mcp/feature-detection.js');
    expect(hasVsCodeMcpDefinitionProviderApi()).toBe(false);
    expect(shouldUseVsCodeMcpDefinitionProvider()).toBe(false);
  });
});
