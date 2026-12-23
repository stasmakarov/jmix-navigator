import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRoleHeatMatrix, scanProject } from '@jmix-navigator/core';
import { describe, expect, it, vi } from 'vitest';

import {
  handleRoleHeatMatrixMessage,
  isRoleHeatEvidencePathAllowed,
} from '../src/roles/role-heat-matrix-messages.js';
import { renderRoleHeatMatrixHtml } from '../src/roles/render-role-heat-matrix-html.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);

describe('renderRoleHeatMatrixHtml', () => {
  it('includes CSP nonce, escapes HTML, disclaimer, CRUD legend, and grant chips', async () => {
    const scan = await scanProject(E2E_ROOT);
    const matrix = buildRoleHeatMatrix(scan);
    const nonce = 'fixed-nonce-abc';
    const html = renderRoleHeatMatrixHtml(matrix, { nonce });

    expect(html).toContain(`style-src 'nonce-${nonce}'`);
    expect(html).toContain(`script-src 'nonce-${nonce}'`);
    expect(html).toContain('default-src \'none\'');
    expect(html).toContain('not effective runtime');
    expect(html).toContain('Entities (C / R / U / D)');
    expect(html).toContain('Views (VIEW)');
    expect(html).toContain('wildcard *');
    expect(html).toContain('crud-chip');
    expect(html).toContain('Ticket.list');

    const evil = '<script>alert(1)</script>';
    const poison = {
      ...matrix,
      disclaimer: evil,
    };
    const escaped = renderRoleHeatMatrixHtml(poison, { nonce });
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped).not.toContain(evil);

    expect(html).toContain('id="view-table"');
    const uiRole = matrix.roles.find((r) => r.code === 'ticket-reader');
    expect(uiRole).toBeDefined();
    expect(html).toContain(`id="view-table"`);
    expect(html).toMatch(
      new RegExp(
        `id="view-table"[\\s\\S]*data-role-id="${uiRole!.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`,
      ),
    );
  });
});

describe('handleRoleHeatMatrixMessage', () => {
  it('opens evidence at workspace-relative paths', async () => {
    const openAtLocation = vi.fn().mockResolvedValue(undefined);
    await handleRoleHeatMatrixMessage(
      { type: 'openLocation', file: 'app-common/src/main/java/Foo.java', line: 12 },
      { refresh: vi.fn(), openAtLocation },
    );
    expect(openAtLocation).toHaveBeenCalledWith('app-common/src/main/java/Foo.java', 12);
  });

  it('rejects path traversal for openLocation', async () => {
    const openAtLocation = vi.fn().mockResolvedValue(undefined);
    await handleRoleHeatMatrixMessage(
      { type: 'openLocation', file: '../../etc/passwd', line: 1 },
      { refresh: vi.fn(), openAtLocation },
    );
    expect(openAtLocation).not.toHaveBeenCalled();
    expect(isRoleHeatEvidencePathAllowed('../../etc/passwd')).toBe(false);
  });
});