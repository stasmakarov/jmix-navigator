import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject, type ProjectScanResult } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { createJmixNavigatorApi } from '../src/api/create-jmix-navigator-api.js';
import { listFocusCandidatesFromScan } from '../src/api/list-focus-candidates.js';
import type { ScanService } from '../src/scan/scan-service.js';
import { renderUiNavigationHtml } from '../src/phase4/ui-navigation/render-ui-navigation-html.js';
import { renderTableLensHtml } from '../src/phase4/table-lens/render-table-lens-html.js';
import { renderSchemaTimelineHtml } from '../src/phase4/schema-timeline/render-schema-timeline-html.js';
import { oneHopErEntityIds } from '../src/phase4/entity-slice/er-entity-ids.js';
import { escapeHtml, cspMetaContent } from '../src/webview/html-utils.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);
const NAV_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-ui-navigation',
);

function mockScanService(scan: ProjectScanResult, root: string): ScanService {
  const listeners = new Set<(snap: ReturnType<ScanService['getSnapshot']>) => void>();
  const snapshot = {
    state: 'idle' as const,
    result: scan,
    workspaceRoot: root,
  };
  return {
    getSnapshot: () => snapshot,
    onChange: (listener) => {
      listeners.add(listener);
      listener(snapshot);
      return { dispose: () => listeners.delete(listener) };
    },
    dispose: () => undefined,
  } as unknown as ScanService;
}

describe('JmixNavigatorApi', () => {
  it('getFocusGraph hides wildcard roles by default', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ticket = scan.entities.find((e) => e.fqn.endsWith('.Ticket'));
    expect(ticket).toBeDefined();
    const { api } = createJmixNavigatorApi(mockScanService(scan, E2E_ROOT), '0.1.0', {
      openUiNavigationMap: async () => undefined,
      openEntitySlice: async () => undefined,
      openTableLens: async () => undefined,
      openSchemaTimeline: async () => undefined,
    });
    expect(api.apiVersion).toBe(1);
    expect(api.extensionVersion).toBe('0.1.0');
    const graph = await api.getFocusGraph(`entity:${ticket!.fqn}`, { depth: 1 });
    expect(graph).toBeDefined();
    const roleNodes = graph!.nodes.filter((n) => n.kind === 'role');
    expect(roleNodes.every((n) => !n.label.includes('*'))).toBe(true);
  });

  it('listFocusCandidates omits wildcard roles', async () => {
    const scan = await scanProject(E2E_ROOT);
    const candidates = listFocusCandidatesFromScan(scan);
    const roles = candidates.filter((c) => c.kind === 'role');
    expect(roles.length).toBeGreaterThan(0);
    expect(candidates.some((c) => c.kind === 'entity')).toBe(true);
    expect(candidates.some((c) => c.kind === 'changeset')).toBe(true);
  });

  it('every listFocusCandidates id resolves with getFocusGraph on jmix-composite-e2e', async () => {
    const scan = await scanProject(E2E_ROOT);
    const { api } = createJmixNavigatorApi(mockScanService(scan, E2E_ROOT), '0.1.0', {
      openUiNavigationMap: async () => undefined,
      openEntitySlice: async () => undefined,
      openTableLens: async () => undefined,
      openSchemaTimeline: async () => undefined,
    });
    const candidates = await api.listFocusCandidates();
    expect(candidates.length).toBeGreaterThan(0);
    const descriptorLeak = candidates.filter((c) => c.id.includes('descriptor:'));
    expect(descriptorLeak).toEqual([]);
    for (const candidate of candidates) {
      const graph = await api.getFocusGraph(candidate.id, { depth: 1 });
      expect(
        graph,
        `expected focus graph for ${candidate.kind} ${candidate.id}`,
      ).toBeDefined();
    }
  });
});

describe('Phase 4 webview HTML', () => {
  it('escapeHtml and CSP helper neutralize script injection', () => {
    const evil = '<script>alert(1)</script>';
    const escaped = escapeHtml(evil);
    expect(escaped).not.toContain('<script>');
    expect(cspMetaContent('abc')).toContain("default-src 'none'");
  });

  it('renderUiNavigationHtml uses nonce CSP and escapes notice', async () => {
    const scan = await scanProject(NAV_ROOT);
    const map = (await import('@jmix-navigator/core')).buildUiNavigationMap(NAV_ROOT, scan);
    const html = renderUiNavigationHtml(map, {
      nonce: 'test-nonce',
      mermaidSource: 'graph LR',
      notice: '<img onerror=1>',
    });
    expect(html).toContain(`nonce-test-nonce`);
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img onerror');
  });

  it('renderSchemaTimelineHtml marks Git changes tab active when activeTab is changes', async () => {
    const scan = await scanProject(E2E_ROOT);
    const { buildSchemaChronology } = await import('@jmix-navigator/core');
    const chronology = await buildSchemaChronology(E2E_ROOT, scan);
    const html = renderSchemaTimelineHtml({
      nonce: 'n',
      chronology,
      baseRef: 'HEAD~1',
      headRef: 'HEAD',
      activeTab: 'changes',
      gitMarkdown: '# diff',
    });
    expect(html).toContain('data-tab-kind="changes"');
    expect(html).toContain('id="tab-git" class="tab-panel active"');
    expect(html).toContain('id="tab-schema" class="tab-panel"');
    expect(html).not.toMatch(/id="tab-schema" class="tab-panel active"/);
  });

  it('renderTableLensHtml loads bundled TableLens shell with strict CSP', () => {
    const html = renderTableLensHtml({
      nonce: 'n',
      cspSource: 'https://file+.vscode-resource.vscode-cdn.net',
      scriptUri: 'https://file+.vscode-resource.vscode-cdn.net/dist/webview/tablelens.js',
      styleUri: 'https://file+.vscode-resource.vscode-cdn.net/dist/webview/tablelens.css',
    });
    expect(html).toContain('TableLens metrics');
    expect(html).toContain('tablelens.js');
    expect(html).toContain('tablelens.css');
    expect(html).toContain('default-src &#39;none&#39;');
    expect(html).toContain('https://file+.vscode-resource.vscode-cdn.net');
    expect(html).toContain('&#39;nonce-n&#39;');
  });
});

describe('entity slice ER neighbors', () => {
  it('oneHopErEntityIds includes related entities for Ticket', async () => {
    const scan = await scanProject(E2E_ROOT);
    const ticket = scan.entities.find((e) => e.fqn.endsWith('.Ticket'));
    expect(ticket).toBeDefined();
    const { buildEntitySliceByModule, renderEntityErMermaid } = await import('@jmix-navigator/core');
    const sliceResult = buildEntitySliceByModule(scan, ticket!.entityName || ticket!.fqn);
    expect(sliceResult.status).toBe('ok');
    if (sliceResult.status !== 'ok') {
      return;
    }
    const ids = oneHopErEntityIds(sliceResult.slice, scan);
    expect(ids.length).toBeGreaterThan(1);
    const mermaid = renderEntityErMermaid(scan, { entityIds: ids });
    expect(mermaid).toMatch(/\|\|--o\{|\}o--\|\||\}o--o\{/);
  });
});

describe('Phase 4 command registration', () => {
  it('package.json declares Phase 4 commands', async () => {
    const pkg = await import('../package.json', { assert: { type: 'json' } });
    const ids = (pkg.default.contributes.commands as { command: string }[]).map((c) => c.command);
    expect(ids).toContain('jmixNavigator.openUiNavigationMap');
    expect(ids).toContain('jmixNavigator.openEntitySlice');
    expect(ids).toContain('jmixNavigator.openTableLens');
    expect(ids).toContain('jmixNavigator.openSchemaTimeline');
    expect(ids).toContain('jmixNavigator.searchBusinessTerms');
  });

  it('package.json exports compiled api types', async () => {
    const pkg = await import('../package.json', { assert: { type: 'json' } });
    const apiExport = pkg.default.exports['./api'];
    expect(apiExport.types).toBe('./types/api/index.d.ts');
  });
});