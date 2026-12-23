import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeModuleMap,
  renderModuleMapMermaid,
} from '@jmix-navigator/core';
import { describe, expect, it, vi } from 'vitest';

import {
  handleModuleMapMessage,
  isEvidencePathAllowed,
} from '../src/modules/module-map-messages.js';
import { mermaidFromModuleMap } from '../src/modules/module-map-export.js';
import { renderModuleMapHtml } from '../src/modules/render-module-map-html.js';

const MM3A_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-multimodule-3a',
);

describe('renderModuleMapHtml', () => {
  it('includes CSP nonce, escapes HTML, and projects builds, couplings, conflicts, findings', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const nonce = 'fixed-nonce-abc';
  const html = renderModuleMapHtml(map, { nonce });

    expect(html).toContain(`style-src 'nonce-${nonce}'`);
    expect(html).toContain(`script-src 'nonce-${nonce}'`);
    expect(html).toContain('default-src \'none\'');
    expect(html).toContain('Modules by build');
    expect(html).toContain('Module couplings');
    expect(html).toContain('Boundary findings');
    expect(html).toContain('ambiguous (no winner)');
    expect(html).not.toContain('<script>alert');

    const primaryApp = map.modules.find((m) => m.name === 'mm3-app-primary-app');
    expect(primaryApp).toBeDefined();
    expect(html).toContain(primaryApp!.name);
    expect(html).toContain(`role-${primaryApp!.role}`);

    const coupling = map.couplings[0];
    expect(coupling).toBeDefined();
    expect(html).toContain(coupling!.from);
    expect(html).toContain('gradleDependsOn');

    const viewConflict = map.conflicts.find(
      (c) => c.kind === 'viewId' && c.symbol === 'mm3a.Catalog.list',
    );
    expect(viewConflict).toBeDefined();
    expect(html).toContain('mm3a.Catalog.list');

    const bomFinding = map.findings.find((f) => f.kind === 'mismatched-bom-version');
    expect(bomFinding).toBeDefined();
    expect(html).toContain('mismatched-bom-version');

    const leak = map.findings.find((f) =>
      f.evidence.some((e) => e.file.includes('CoreFlowUiLeak.java')),
    );
    expect(leak).toBeDefined();
    expect(html).toContain('CoreFlowUiLeak.java');

    const evil = '<img src=x onerror=1>';
    const poison = { ...map, findings: [{ ...leak!, message: evil }] };
    const escapedHtml = renderModuleMapHtml(poison, { nonce });
    expect(escapedHtml).toContain('&lt;img');
    expect(escapedHtml).not.toContain(evil);
  });

  it('embeds coupling evidence in JSON payload for the evidence panel', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const html = renderModuleMapHtml(map, { nonce: 'n' });
    const withEvidence = map.couplings.find((c) => c.evidence.length > 0);
    expect(withEvidence).toBeDefined();
    const ev = withEvidence!.evidence[0]!;
    expect(html).toContain(ev.file);
    expect(html).toContain(ev.detail);
  });
});

describe('handleModuleMapMessage', () => {
  it('opens evidence at exact file:line when path is workspace-relative', async () => {
    const openAtLocation = vi.fn().mockResolvedValue(undefined);
    await handleModuleMapMessage(
      { type: 'openLocation', file: 'mm3-app-primary/app/build.gradle', line: 3 },
      {
        refresh: vi.fn(),
        copyMermaid: vi.fn(),
        openMermaidDocument: vi.fn(),
        openAtLocation,
      },
    );
    expect(openAtLocation).toHaveBeenCalledWith('mm3-app-primary/app/build.gradle', 3);
  });

  it('rejects path traversal in evidence file paths', async () => {
    const openAtLocation = vi.fn().mockResolvedValue(undefined);
    await handleModuleMapMessage(
      { type: 'openLocation', file: '../../etc/passwd', line: 1 },
      {
        refresh: vi.fn(),
        copyMermaid: vi.fn(),
        openMermaidDocument: vi.fn(),
        openAtLocation,
      },
    );
    expect(openAtLocation).not.toHaveBeenCalled();
    expect(isEvidencePathAllowed('../../etc/passwd')).toBe(false);
    expect(isEvidencePathAllowed('src/main/java/Foo.java')).toBe(true);
  });

  it('forwards refresh and mermaid export actions', async () => {
    const refresh = vi.fn().mockResolvedValue(undefined);
    const copyMermaid = vi.fn().mockResolvedValue(undefined);
  const openMermaidDocument = vi.fn().mockResolvedValue(undefined);
    await handleModuleMapMessage({ type: 'refresh' }, {
      refresh,
      copyMermaid,
      openMermaidDocument,
      openAtLocation: vi.fn(),
    });
    await handleModuleMapMessage({ type: 'copyMermaid', collapseStarters: true }, {
      refresh,
      copyMermaid,
      openMermaidDocument,
      openAtLocation: vi.fn(),
    });
    expect(refresh).toHaveBeenCalled();
    expect(copyMermaid).toHaveBeenCalledWith(true);
  });
});

describe('module map Mermaid export', () => {
  it('matches renderModuleMapMermaid() byte-for-byte on jmix-multimodule-3a', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const fromHelper = mermaidFromModuleMap(map);
    const fromCore = renderModuleMapMermaid({
      builds: map.builds,
      modules: map.modules,
      couplings: map.couplings,
    });
    expect(fromHelper).toBe(fromCore);
    expect(fromHelper.endsWith('\n')).toBe(true);
    expect(fromHelper.startsWith('flowchart BT')).toBe(true);
  });
});