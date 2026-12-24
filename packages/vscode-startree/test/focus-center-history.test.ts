import { describe, expect, it } from 'vitest';

import { FocusCenterHistory } from '../src/focus-center-history.js';

describe('FocusCenterHistory', () => {
  it('push truncates forward branch and navigate moves across centers', () => {
    const h = new FocusCenterHistory();
    h.push('entity:A');
    h.push('view:B');
    h.push('entity:C');
    expect(h.canBack).toBe(true);
    expect(h.navigate(-1)).toBe('view:B');
    expect(h.navigate(-1)).toBe('entity:A');
    expect(h.canBack).toBe(false);
    h.push('view:D');
    expect(h.snapshot()).toEqual(['entity:A', 'view:D']);
    expect(h.navigate(-1)).toBe('entity:A');
    expect(h.navigate(1)).toBe('view:D');
  });
});