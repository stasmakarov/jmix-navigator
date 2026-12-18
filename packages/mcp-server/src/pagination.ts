const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

export interface ListPageInput {
  limit?: number;
  cursor?: string;
}

export interface ListPageResult<T> {
  items: T[];
  total: number;
  nextCursor: string | null;
  truncated: boolean;
}

interface EncodedCursor {
  v: 1;
  modelRevision: string;
  offset: number;
}

export function resolveListLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
}

export function encodeListCursor(modelRevision: string, offset: number): string {
  const payload: EncodedCursor = { v: 1, modelRevision, offset };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeListCursor(
  cursor: string,
  modelRevision: string,
): { ok: true; offset: number } | { ok: false; reason: string } {
  let parsed: EncodedCursor;
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf8');
    parsed = JSON.parse(json) as EncodedCursor;
  } catch {
    return { ok: false, reason: 'Invalid cursor encoding' };
  }
  if (parsed.v !== 1 || typeof parsed.offset !== 'number' || parsed.offset < 0) {
    return { ok: false, reason: 'Invalid cursor payload' };
  }
  if (parsed.modelRevision !== modelRevision) {
    return {
      ok: false,
      reason:
        'Cursor modelRevision does not match the current snapshot; restart pagination from the beginning',
    };
  }
  return { ok: true, offset: parsed.offset };
}

export function paginateArray<T>(
  allItems: T[],
  modelRevision: string,
  input: ListPageInput,
): { page: ListPageResult<T>; cursorError?: string } {
  const limit = resolveListLimit(input.limit);
  let offset = 0;
  if (input.cursor) {
    const decoded = decodeListCursor(input.cursor, modelRevision);
    if (!decoded.ok) {
      return {
        page: { items: [], total: allItems.length, nextCursor: null, truncated: false },
        cursorError: decoded.reason,
      };
    }
    offset = decoded.offset;
  }

  const items = allItems.slice(offset, offset + limit);
  const nextOffset = offset + items.length;
  const hasMore = nextOffset < allItems.length;
  return {
    page: {
      items,
      total: allItems.length,
      nextCursor: hasMore ? encodeListCursor(modelRevision, nextOffset) : null,
      truncated: hasMore,
    },
  };
}