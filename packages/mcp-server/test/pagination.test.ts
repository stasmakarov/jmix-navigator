import { describe, expect, it } from 'vitest';

import {
  decodeListCursor,
  encodeListCursor,
  hashListScope,
  paginateArray,
} from '../src/pagination.js';

const SCOPE = { tool: 'test_tool', filters: { module: null as string | null } };
const REV = 'rev-abc';

describe('pagination cursor', () => {
  it('rejects null JSON payload (bnVsbA)', () => {
    const result = decodeListCursor('bnVsbA', REV, SCOPE);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('Invalid cursor payload');
    }
  });

  it('rejects numeric JSON payload', () => {
    const cursor = Buffer.from('42', 'utf8').toString('base64url');
    const result = decodeListCursor(cursor, REV, SCOPE);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('Invalid cursor payload');
    }
  });

  it('rejects string JSON payload', () => {
    const cursor = Buffer.from(JSON.stringify('hello'), 'utf8').toString('base64url');
    const result = decodeListCursor(cursor, REV, SCOPE);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('Invalid cursor payload');
    }
  });

  it('rejects cursor from a different tool or filter hash', () => {
    const cursor = encodeListCursor(REV, 10, {
      tool: 'check_consistency',
      filters: { module: null },
    });
    const wrongTool = decodeListCursor(cursor, REV, {
      tool: 'list_unresolved',
      filters: { module: null },
    });
    expect(wrongTool.ok).toBe(false);

    const wrongFilters = decodeListCursor(cursor, REV, {
      tool: 'check_consistency',
      filters: { module: 'app-common' },
    });
    expect(wrongFilters.ok).toBe(false);
    if (!wrongFilters.ok) {
      expect(wrongFilters.reason).toContain('filters');
    }
  });

  it('stable filter hash ignores object key order', () => {
    expect(hashListScope({ a: 1, b: 2 })).toBe(hashListScope({ b: 2, a: 1 }));
  });

  it('stable filter hash ignores array element order for primitives', () => {
    expect(hashListScope({ locales: ['ru', 'en'] })).toBe(hashListScope({ locales: ['en', 'ru'] }));
  });

  it('rejects non-integer cursor offset', () => {
    const payload = Buffer.from(
      JSON.stringify({
        v: 2,
        modelRevision: REV,
        offset: 1.5,
        tool: SCOPE.tool,
        scopeHash: hashListScope(SCOPE.filters),
      }),
      'utf8',
    ).toString('base64url');
    const result = decodeListCursor(payload, REV, SCOPE);
    expect(result.ok).toBe(false);
  });

  it('paginateArray returns cursor errors without throwing', () => {
    const page = paginateArray([1, 2, 3], REV, SCOPE, { cursor: 'bnVsbA' });
    expect(page.cursorError).toBe('Invalid cursor payload');
    expect(page.page.items).toEqual([]);
  });
});