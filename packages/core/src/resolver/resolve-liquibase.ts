import type { EntityFact, LiquibaseOperationFact } from '../model/index.js';
import { buildTableToEntityMap, normalizeTableName } from './table-names.js';

export function resolveLiquibaseOperations(
  operations: LiquibaseOperationFact[],
  entities: EntityFact[],
): LiquibaseOperationFact[] {
  const tableMap = buildTableToEntityMap(entities);
  return operations.map((op) => {
    if (!op.tableName) {
      return { ...op };
    }
    const link = tableMap.get(normalizeTableName(op.tableName));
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