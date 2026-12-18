import { createHash } from 'node:crypto';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

export interface ListPageInput {
  limit?: number;
  cursor?: string;
}

export interface ListCursorScope {
  tool: string;
  filters: Record<string, unknown>;
}

export interface ListPageResult<T> {
  items: T[];
  total: number;
  nextCursor: string | null;
  truncated: boolean;
}

interface EncodedCursor {
  v: 2;
  modelRevision: string;
  offset: number;
  tool: string;
  scopeHash: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sortKeysDeep(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    const mapped = value.map((item) => sortKeysDeep(item));
    if (
      mapped.every(
        (item) =>
          item === null ||
          typeof item === 'string' ||
          typeof item === 'number' ||
          typeof item === 'boolean',
      )
    ) {
      return [...mapped].sort((a, b) => String(a).localeCompare(String(b)));
    }
    return mapped;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    out[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
  }
  return out;
}

/** Stable hash of normalized tool filters for cursor binding. */
export function hashListScope(filters: Record<string, unknown>): string {
  const normalized = sortKeysDeep(filters) as Record<string, unknown>;
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex').slice(0, 16);
}

export function resolveListLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
}

export function encodeListCursor(
  modelRevision: string,
  offset: number,
  scope: ListCursorScope,
): string {
  const payload: EncodedCursor = {
    v: 2,
    modelRevision,
    offset,
    tool: scope.tool,
    scopeHash: hashListScope(scope.filters),
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeListCursor(
  cursor: string,
  modelRevision: string,
  scope: ListCursorScope,
): { ok: true; offset: number } | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    const json = Buffer.from(cursor, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'Invalid cursor encoding' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, reason: 'Invalid cursor payload' };
  }

  if (parsed.v !== 2) {
    return { ok: false, reason: 'Invalid cursor payload' };
  }
  if (
    typeof parsed.offset !== 'number' ||
    parsed.offset < 0 ||
    !Number.isFinite(parsed.offset) ||
    !Number.isInteger(parsed.offset)
  ) {
    return { ok: false, reason: 'Invalid cursor payload' };
  }
  if (typeof parsed.modelRevision !== 'string' || parsed.modelRevision.length < 1) {
    return { ok: false, reason: 'Invalid cursor payload' };
  }
  if (typeof parsed.tool !== 'string' || parsed.tool.length < 1) {
    return { ok: false, reason: 'Invalid cursor payload' };
  }
  if (typeof parsed.scopeHash !== 'string' || parsed.scopeHash.length < 1) {
    return { ok: false, reason: 'Invalid cursor payload' };
  }

  if (parsed.modelRevision !== modelRevision) {
    return {
      ok: false,
      reason:
        'Cursor modelRevision does not match the current snapshot; restart pagination from the beginning',
    };
  }
  if (parsed.tool !== scope.tool) {
    return {
      ok: false,
      reason: 'Cursor does not match this tool; restart pagination from the beginning',
    };
  }
  const expectedScopeHash = hashListScope(scope.filters);
  if (parsed.scopeHash !== expectedScopeHash) {
    return {
      ok: false,
      reason:
        'Cursor filters do not match the current request; restart pagination from the beginning',
    };
  }

  return { ok: true, offset: parsed.offset };
}

export function paginateArray<T>(
  allItems: T[],
  modelRevision: string,
  scope: ListCursorScope,
  input: ListPageInput,
): { page: ListPageResult<T>; cursorError?: string } {
  const limit = resolveListLimit(input.limit);
  let offset = 0;
  if (input.cursor) {
    const decoded = decodeListCursor(input.cursor, modelRevision, scope);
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
      nextCursor: hasMore ? encodeListCursor(modelRevision, nextOffset, scope) : null,
      truncated: hasMore,
    },
  };
}