import { describe, expect, it } from 'vitest';

import type { EntityFact, RelationFact } from '../src/model/index.js';
import { entityNodeId } from '../src/model/index.js';
import { resolveJavaModel } from '../src/resolver/resolve-entities.js';

function entity(
  fqn: string,
  entityName: string,
  pkg: string,
  javaFile: string,
): EntityFact {
  return {
    id: entityNodeId(fqn),
    moduleId: 'module:core',
    package: pkg,
    fqn,
    entityName,
    javaFile,
    provenance: { file: javaFile, line: 1, confidence: 'explicit' },
    isMappedSuperclass: false,
    isEmbeddable: false,
    isDtoEntity: false,
  };
}

describe('resolveJavaModel', () => {
  it('resolves superclass and relation targets within package', () => {
    const entities = [
      entity('com.a.Base', 'Base', 'com.a', 'Base.java'),
      entity('com.a.Child', 'Child', 'com.a', 'Child.java'),
      entity('com.a.Order', 'Order', 'com.a', 'Order.java'),
    ];
    entities[1].superclassRef = 'Base';
    const relations: RelationFact[] = [
      {
        id: 'relation:com.a.Order.customer',
        entityId: entities[2].id,
        attributeId: 'attribute:com.a.Order.customer',
        kind: 'MANY_TO_ONE',
        targetEntityRef: 'Base',
        provenance: { file: 'Order.java', line: 5, confidence: 'explicit' },
      },
    ];
    const result = resolveJavaModel(entities, relations);
    expect(result.entities.find((e) => e.fqn === 'com.a.Child')?.superclassFqn).toBe(
      'com.a.Base',
    );
    expect(result.relations[0].targetEntityFqn).toBe('com.a.Base');
    expect(result.unresolved).toHaveLength(0);
  });

  it('reports duplicate entity names', () => {
    const entities = [
      entity('com.a.One', 'Same', 'com.a', 'One.java'),
      entity('com.b.Two', 'Same', 'com.b', 'Two.java'),
    ];
    const result = resolveJavaModel(entities, []);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].kind).toBe('duplicate-entity-name');
    expect(result.conflicts[0].nodeIds).toHaveLength(2);
  });
});