import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { scanProject } from '../src/discovery/scan-project.js';
import { buildEntityCardModel } from '../src/context/build-entity-card-model.js';
import { formatEntityContextMarkdown } from '../src/context/format-entity-context.js';
import { entityNodeId } from '../src/model/ids.js';

const MINI = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-entities-mini',
);

describe('entity card nullable from @Column(nullable = false)', () => {
  it('marks Column nullable=false as not-null in the card and entity context', async () => {
    const scan = await scanProject(MINI);
    const entityId = entityNodeId('com.fixture.entity.Customer');
    const model = buildEntityCardModel(scan, entityId);
    expect(model).toBeDefined();
    const byName = Object.fromEntries(model!.attributes.map((a) => [a.name, a]));
    expect(byName.code?.nullable).toBe(false);
    expect(byName.note?.nullable).toBe(true);
    expect(byName.name?.nullable).toBe(true);
    expect(byName.id?.nullable).toBe(false);

    const extracted = scan.attributes.find(
      (a) => a.entityFqn === 'com.fixture.entity.Customer' && a.name === 'code',
    );
    expect(extracted?.jpaNotNullable).toBe(true);

    const md = formatEntityContextMarkdown(scan, entityId);
    expect(md).toMatch(/\*\*code:\*\*.*not-null/);
    expect(md).toMatch(/\*\*note:\*\*.*nullable/);
    expect(md).toMatch(/\*\*name:\*\*.*nullable/);
  });
});
