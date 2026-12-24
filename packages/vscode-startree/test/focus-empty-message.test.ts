import { describe, expect, it } from 'vitest';

import { focusGraphEmptyMessage } from '../src/focus-empty-message.js';

describe('focusGraphEmptyMessage', () => {
  it('mentions unknown center and cursorignore', () => {
    const msg = focusGraphEmptyMessage('entity:missing.Entity');
    expect(msg).toContain('entity:missing.Entity');
    expect(msg).toMatch(/cursorignore/i);
  });
});