import { describe, expect, it } from 'vitest';

import { parseWebviewMessage } from '../src/webview/messages.js';

describe('webview message validation', () => {
  it('accepts known messages only', () => {
    expect(parseWebviewMessage({ type: 'ready' })).toEqual({ type: 'ready' });
    expect(parseWebviewMessage({ type: 'focusHere', nodeId: 'entity:x' })).toEqual({
      type: 'focusHere',
      nodeId: 'entity:x',
    });
    expect(parseWebviewMessage({ type: 'setDepth', depth: 2 })).toEqual({ type: 'setDepth', depth: 2 });
  });

  it('rejects malformed payloads', () => {
    expect(parseWebviewMessage(null)).toBeUndefined();
    expect(parseWebviewMessage({ type: 'focusHere' })).toBeUndefined();
    expect(parseWebviewMessage({ type: 'setMaxNodes', maxNodes: 50 })).toBeUndefined();
    expect(parseWebviewMessage({ type: 'evil', html: '<script>' })).toBeUndefined();
  });
});