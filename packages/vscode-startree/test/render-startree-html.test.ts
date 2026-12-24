import { describe, expect, it } from 'vitest';

import { escapeHtml, cspMetaContent, jsonForScript } from '../src/webview/html-utils.js';
import { renderStartreeHtml } from '../src/webview/render-startree-html.js';

describe('StarTree webview HTML', () => {
  it('escapes XSS in dynamic values', () => {
    const html = renderStartreeHtml({
      nonce: 'abc',
      cspSource: 'https://example.test',
      scriptUri: 'https://example.test/main.js"><script>alert(1)</script>',
      styleUri: 'https://example.test/style.css',
      title: '<img onerror=alert(1)>',
    });
    expect(html).not.toContain('<img onerror');
    expect(html).toContain('&lt;img onerror=alert(1)&gt;');
    expect(html).not.toContain('"><script>');
  });

  it('builds strict CSP with nonce and cspSource', () => {
    const csp = cspMetaContent('https://vscode-cdn.net', 'n-123');
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("https://vscode-cdn.net");
    expect(csp).toContain("'nonce-n-123'");
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('https://cdn');
  });

  it('jsonForScript escapes < for script safety', () => {
    expect(jsonForScript({ a: '</script>' })).not.toContain('</script>');
  });

  it('escapeHtml covers quotes', () => {
    expect(escapeHtml(`"'&<>`)).toBe('&quot;&#39;&amp;&lt;&gt;');
  });
});