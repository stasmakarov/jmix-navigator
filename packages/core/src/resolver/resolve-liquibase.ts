import type { EntityFact, LiquibaseOperationFact } from '../model/index.js';
import { buildTableToEntityMap, normalizeTableName } from './table-names.js';

function buildTableRenameForwardMap(
  operations: LiquibaseOperationFact[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const op of operations) {
    if (op.kind !== 'renameTable' || !op.tableRename) {
      continue;
    }
    map.set(normalizeTableName(op.tableRename.from), normalizeTableName(op.tableRename.to));
  }
  return map;
}

function forwardTableRename(
  tableName: string,
  renames: Map<string, string>,
): string {
  let current = normalizeTableName(tableName);
  const seen = new Set<string>();
  while (true) {
    const next = renames.get(current);
    if (!next || seen.has(current)) {
      break;
    }
    seen.add(current);
    current = next;
  }
  return current;
}

export function resolveLiquibaseOperations(
  operations: LiquibaseOperationFact[],
  entities: EntityFact[],
): LiquibaseOperationFact[] {
  const tableMap = buildTableToEntityMap(entities);
  const renames = buildTableRenameForwardMap(operations);

  return operations.map((op) => {
    let lookupTable = op.tableName;
    if (op.kind === 'renameTable' && op.tableRename) {
      lookupTable = op.tableRename.to;
    } else if (lookupTable) {
      lookupTable = forwardTableRename(lookupTable, renames);
    }

    if (!lookupTable) {
      return { ...op };
    }
    const link = tableMap.get(normalizeTableName(lookupTable));
    if (!link) {
      return { ...op };
    }
    return {
      ...op,
      entityId: link.entityId,
      tableLinkConfidence: link.confidence,
    };
  });
}