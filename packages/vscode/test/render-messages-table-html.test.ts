import { describe, expect, it } from 'vitest';

import { escapeHtml, renderMessagesTableHtml } from '../src/messages/render-messages-table-html.js';
import type { MessagesTableViewModel } from '@jmix-navigator/core';

const model: MessagesTableViewModel = {
  title: 'com.example/messages',
  columns: [
    {
      id: 'default',
      label: 'default',
      fileName: 'messages.properties',
      fileMissing: false,
      undeclared: false,
      readOnly: false,
      version: 3,
      createOffered: false,
    },
    {
      id: 'l:ru',
      label: 'ru (read-only)',
      fileName: 'messages_ru.properties',
      fileMissing: false,
      undeclared: false,
      readOnly: true,
      readOnlyReason: 'Matched by .cursorignore. <script>alert(1)</script>',
      version: 1,
      createOffered: false,
    },
  ],
  rows: [
    {
      key: '<img src=x onerror=alert(1)>',
      group: 'com.example/<b>',
      missing: true,
      cells: {
        default: {
          status: 'value',
          value: '</textarea><script>alert(1)</script>',
          fallback: { label: 'ru', value: '<b>no</b>' },
        },
        'l:ru': { status: 'missing', value: '' },
      },
    },
  ],
  dirtyFiles: ['messages.properties'],
  conflicts: [{ key: 'shared', otherBundle: 'com.other/messages' }],
  notice: 'Reloaded <b>safely</b>',
};

describe('renderMessagesTableHtml', () => {
  it('escapes HTML and keeps a nonce CSP', () => {
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
    const nonce = 'nonce+/=abc';
    const html = renderMessagesTableHtml(model, nonce);
    expect(html).toContain(`style-src 'nonce-${nonce}'`);
    expect(html).toContain(`script-src 'nonce-${nonce}'`);
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain('&lt;/textarea&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('onclick=');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('Only missing');
    expect(html).toContain('>Undo<');
    expect(html).toContain('Matched by .cursorignore.');
    expect(html).toContain('messages_ru.properties');
    expect(html).not.toContain('src/main');
    expect(html).not.toContain('file://');
    expect(html).not.toMatch(/[A-Za-z]:\\/);
  });

  it('preserves leading newline in textarea values per HTML5 parsing rules', () => {
    const multi: MessagesTableViewModel = {
      ...model,
      rows: [
        {
          key: 'multi',
          missing: false,
          cells: {
            default: { status: 'value', value: '\nline2' },
            'l:ru': { status: 'missing', value: '' },
          },
        },
      ],
    };
    const html = renderMessagesTableHtml(multi, 'n1');
    expect(html).toContain('>\n\nline2</textarea>');
  });
});