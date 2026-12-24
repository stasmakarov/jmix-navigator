import { describe, expect, it } from 'vitest';

import { cspMetaContent } from '../src/webview/html-utils.js';
import { renderTableLensHtml } from '../src/phase4/table-lens/render-table-lens-html.js';

describe('renderTableLensHtml', () => {
  it('notice fallback uses strict CSP with cspSource', () => {
    const html = renderTableLensHtml({
      nonce: 'n',
      cspSource: 'https://vscode-cdn.net',
      notice: 'Scan not ready.',
    });
    expect(html).toContain('default-src &#39;none&#39;');
    expect(html).toContain('https://vscode-cdn.net');
    expect(html).toContain('&#39;nonce-n&#39;');
    expect(html).toContain('Scan not ready.');
  });

  it('shell loads bundled tablelens assets', () => {
    const csp = cspMetaContent('https://example.vscode-cdn.net', 'abc');
    expect(csp).toContain('font-src');
    const html = renderTableLensHtml({
      nonce: 'abc',
      cspSource: 'https://example.vscode-cdn.net',
      scriptUri: 'https://example.vscode-cdn.net/dist/webview/tablelens.js',
      styleUri: 'https://example.vscode-cdn.net/dist/webview/tablelens.css',
    });
    expect(html).toContain('tablelens.js');
    expect(html).toContain('tablelens.css');
    expect(html).toContain('id="tablelens-host"');
    expect(html).toContain(
      'script-src https://example.vscode-cdn.net &#39;nonce-abc&#39;',
    );
  });
});