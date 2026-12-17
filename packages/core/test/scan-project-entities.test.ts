import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { scanProject } from '../src/index.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

describe('scanProject — Java entities and enums', () => {
  it('scans jmix-entities-mini fixture end-to-end', async () => {
    const root = path.join(FIXTURES, 'jmix-entities-mini');
    const result = await scanProject(root);

    expect(result.jmix.isJmixProject).toBe(true);
    const entityFqns = result.entities.map((e) => e.fqn).sort();
    expect(entityFqns).toContain('com.fixture.entity.Customer');
    expect(entityFqns).toContain('com.fixture.entity.OrderDto');
    expect(entityFqns).toContain('com.fixture.entity.BaseEntity');

    const dto = result.entities.find((e) => e.fqn === 'com.fixture.entity.OrderDto');
    expect(dto?.isDtoEntity).toBe(true);

    const customer = result.entities.find((e) => e.fqn === 'com.fixture.entity.Customer');
    expect(customer?.entityName).toBe('fixt_Customer');
    expect(customer?.tableName).toBe('FIXT_CUSTOMER');
    expect(customer?.instanceName?.attributeName).toBe('name');
    expect(customer?.superclassFqn).toBe('com.fixture.entity.BaseEntity');

    const order = result.entities.find((e) => e.fqn === 'com.fixture.entity.Order');
    const orderRelations = result.relations.filter((r) => r.entityId === order?.id);
    expect(orderRelations.length).toBeGreaterThanOrEqual(6);
    expect(orderRelations.some((r) => r.targetEntityFqn === 'com.fixture.entity.Customer')).toBe(
      true,
    );

    expect(result.enums.some((e) => e.fqn === 'com.fixture.entity.Status')).toBe(true);
    expect(result.enumValues.filter((v) => v.enumFqn === 'com.fixture.entity.Status')).toHaveLength(
      2,
    );

    const parseGaps = result.gaps.filter((g) => g.kind === 'parse-error');
    expect(parseGaps.some((g) => g.path?.endsWith('BrokenSyntax.java'))).toBe(true);
    expect(entityFqns).toContain('com.fixture.entity.Java21Shell');

    expect(
      result.conflicts.some(
        (c) => c.kind === 'duplicate-entity-name' && c.symbol === 'fixt_Dup',
      ),
    ).toBe(true);
  });
});