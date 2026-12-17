import type { EntityFact } from '../model/index.js';

export class JavaSymbolIndex {
  readonly entityByFqn = new Map<string, EntityFact>();
  readonly entitiesByEntityName = new Map<string, EntityFact[]>();
  readonly entitiesByPackageAndSimple = new Map<string, EntityFact>();

  constructor(entities: EntityFact[]) {
    for (const entity of entities) {
      this.entityByFqn.set(entity.fqn, entity);
      const byName = this.entitiesByEntityName.get(entity.entityName) ?? [];
      byName.push(entity);
      this.entitiesByEntityName.set(entity.entityName, byName);
      const simple = entity.fqn.split('.').pop() ?? entity.fqn;
      const pkgKey = `${entity.package}\0${simple}`;
      this.entitiesByPackageAndSimple.set(pkgKey, entity);
    }
  }
}