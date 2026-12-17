import type { EntityFact } from '../model/index.js';

export function normalizeTableName(name: string): string {
  let t = name.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    t = t.slice(1, -1);
  }
  const dot = t.lastIndexOf('.');
  if (dot >= 0) {
    t = t.slice(dot + 1);
  }
  return t.toLowerCase();
}

export function normalizeColumnName(name: string): string {
  return normalizeTableName(name);
}

export function camelToUpperSnake(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[-\s]+/g, '_')
    .toUpperCase();
}

export interface TableEntityLink {
  entityId: string;
  entityFqn: string;
  confidence: 'explicit' | 'derived';
}

/** Map normalized table name → entity (first explicit, else derived). */
export function buildTableToEntityMap(entities: EntityFact[]): Map<string, TableEntityLink> {
  const map = new Map<string, TableEntityLink>();

  for (const entity of entities) {
    if (entity.isDtoEntity || entity.isEmbeddable || entity.isMappedSuperclass) {
      continue;
    }
    const derivedNames = new Set<string>();
    if (entity.entityName) {
      derivedNames.add(normalizeTableName(entity.entityName));
      derivedNames.add(normalizeTableName(camelToUpperSnake(entity.entityName)));
    }
    const simple = entity.fqn.split('.').pop();
    if (simple) {
      derivedNames.add(normalizeTableName(simple));
      derivedNames.add(normalizeTableName(camelToUpperSnake(simple)));
    }

    if (entity.tableName) {
      const key = normalizeTableName(entity.tableName);
      if (!map.has(key)) {
        map.set(key, {
          entityId: entity.id,
          entityFqn: entity.fqn,
          confidence: 'explicit',
        });
      }
    }

    for (const derived of derivedNames) {
      if (!map.has(derived)) {
        map.set(derived, {
          entityId: entity.id,
          entityFqn: entity.fqn,
          confidence: 'derived',
        });
      }
    }
  }

  return map;
}