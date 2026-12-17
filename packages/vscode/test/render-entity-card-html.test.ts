import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { entityNodeId, scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildEntityCardModel } from '../src/entity-card/build-entity-card-model.js';
import { escapeHtml, renderEntityCardHtml } from '../src/entity-card/render-entity-card-html.js';

const E2E = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);

describe('renderEntityCardHtml', () => {
  it('escapes HTML in entity names', () => {
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
  });

  it('includes CSP nonce, sections, and action buttons without send-to-chat', async () => {
    const result = await scanProject(E2E);
    const ticketId = entityNodeId('com.e2e.common.entity.Ticket');
    const model = buildEntityCardModel(result, ticketId)!;
    const nonce = 'test-nonce-123';
    const html = renderEntityCardHtml(model, { nonce, entityId: ticketId });

    expect(html).toContain(`style-src 'nonce-${nonce}'`);
    expect(html).toContain(`script-src 'nonce-${nonce}'`);
    expect(html).toContain('Preview Context');
    expect(html).toContain('Copy Context');
    expect(html).not.toMatch(/send.*chat/i);
    expect(html).not.toContain('Send to');
    expect(html).toContain('Attributes &amp; columns');
    expect(html).toContain('Diagnostics &amp; honesty');
    expect(html).not.toContain('<script>alert');
  });

  it('renders removed state', () => {
    const html = renderEntityCardHtml(undefined, {
      nonce: 'n',
      entityId: 'gone',
      removed: true,
    });
    expect(html).toContain('Entity removed');
  });
});