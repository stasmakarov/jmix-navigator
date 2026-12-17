import type { LiquibaseOperationFact } from '../model/index.js';

const OP_PREFIX = 'liquibase-op:';

export function parseLiquibaseOpSortKey(id: string): { changesetFactId: string; opIndex: number } {
  if (!id.startsWith(OP_PREFIX)) {
    return { changesetFactId: id, opIndex: 0 };
  }
  const rest = id.slice(OP_PREFIX.length);
  const lastColon = rest.lastIndexOf(':');
  if (lastColon < 0) {
    return { changesetFactId: rest, opIndex: 0 };
  }
  const opIndex = Number.parseInt(rest.slice(lastColon + 1), 10);
  return {
    changesetFactId: rest.slice(0, lastColon),
    opIndex: Number.isFinite(opIndex) ? opIndex : 0,
  };
}

export function compareLiquibaseOperationFacts(
  a: LiquibaseOperationFact,
  b: LiquibaseOperationFact,
): number {
  const ka = parseLiquibaseOpSortKey(a.id);
  const kb = parseLiquibaseOpSortKey(b.id);
  const byChangeset = ka.changesetFactId.localeCompare(kb.changesetFactId);
  if (byChangeset !== 0) {
    return byChangeset;
  }
  return ka.opIndex - kb.opIndex;
}

export function sortLiquibaseOperationsInPlace<T extends LiquibaseOperationFact>(ops: T[]): void {
  ops.sort(compareLiquibaseOperationFacts);
}