import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  buildLiquibaseExecutionOrder,
  buildSchemaChronology,
  changelogNodeId,
} from '../src/index.js';
import { parseLiquibaseChangelogXml } from '../src/scanner/xml/parse-liquibase.js';

const MODULE = 'module:mini';

function writeXml(dir: string, rel: string, body: string): void {
  const abs = path.join(dir, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, body, 'utf8');
}

function buildMiniModel(
  workspaceRoot: string,
  rootFile: string,
  extraFiles: string[],
): Awaited<ReturnType<typeof scanProject>> {
  const liquibaseChangelogs = [];
  const liquibaseChangesets = [];
  const liquibaseOperations = [];

  const all = [rootFile, ...extraFiles];
  for (const file of all) {
    const text = readFileSync(path.join(workspaceRoot, file), 'utf8');
    const parsed = parseLiquibaseChangelogXml(text, file, MODULE);
    if (parsed.changelog) {
      liquibaseChangelogs.push(parsed.changelog);
    }
    liquibaseChangesets.push(...parsed.changesets);
    liquibaseOperations.push(...parsed.operations);
  }

  return {
    schemaVersion: '0.3.0',
    workspaceRoot,
    jmix: { isJmixProject: false, provenance: [] },
    modules: [
      {
        id: MODULE,
        projectPath: ':',
        name: 'mini',
        directory: '.',
        buildRoot: '.',
        discoveredFiles: {
          javaFiles: [],
          xmlResources: [],
          viewXmlFiles: [],
          liquibaseFiles: all,
          messageBundles: [],
          menuXmlFiles: [],
        },
      },
    ],
    entities: [],
    attributes: [],
    relations: [],
    enums: [],
    enumValues: [],
    views: [],
    viewDataContainers: [],
    roles: [],
    roleEntityPolicies: [],
    roleEntityAttributePolicies: [],
    roleViewPolicies: [],
    roleMenuPolicies: [],
    roleSpecificPolicies: [],
    roleJpqlPolicies: [],
    rolePredicatePolicies: [],
    liquibaseChangelogs,
    liquibaseChangesets,
    liquibaseOperations,
    messageBundles: [],
    messageEntries: [],
    menus: [],
    menuItems: [],
    dataRepositories: [],
    fragments: [],
    beans: [],
    endpoints: [],
    dataStores: [
      {
        id: 'data-store:main',
        name: 'main',
        displayName: 'Main Data Store',
        liquibaseChangelogId: changelogNodeId(rootFile),
        moduleId: MODULE,
        provenance: { file: rootFile, line: 1, confidence: 'explicit' },
      },
    ],
    buildScripts: [],
    configurationFiles: [],
    styleFiles: [],
    deploymentFiles: [],
    gaps: [],
    unresolved: [],
    conflicts: [],
    diagnostics: [],
  };
}

describe('Liquibase execution order', () => {
  it('orders include directives and changesets in changelog document order', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-chrono-order-'));
    try {
      writeXml(
        tmp,
        'db/root.xml',
        `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <include file="010-a.xml" relativeToChangelogFile="true"/>
  <changeSet id="middle" author="mid">
    <createTable tableName="MID_TBL"><column name="ID" type="INT"/></createTable>
  </changeSet>
  <include file="020-b.xml" relativeToChangelogFile="true"/>
</databaseChangeLog>`,
      );
      writeXml(
        tmp,
        'db/010-a.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="first" author="a"><createTable tableName="A_TBL"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      writeXml(
        tmp,
        'db/020-b.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="last" author="b"><createTable tableName="B_TBL"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );

      const model = buildMiniModel(tmp, 'db/root.xml', ['db/010-a.xml', 'db/020-b.xml']);
      const order = await buildLiquibaseExecutionOrder(tmp, model);
      expect(order.changesets.map((c) => c.changesetId)).toEqual(['first', 'middle', 'last']);
      expect(order.changesets.map((c) => c.orderIndex)).toEqual([0, 1, 2]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('marks partial reasons for contexts, preconditions, and opaque sql', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-chrono-partial-'));
    try {
      writeXml(
        tmp,
        'db/partial.xml',
        `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="ctx" author="x" contexts="prod">
    <preConditions onFail="MARK_RAN"><sqlCheck expectedResult="1">SELECT 1</sqlCheck></preConditions>
    <sql>UPDATE MY_TBL SET X = 1</sql>
  </changeSet>
</databaseChangeLog>`,
      );
      const model = buildMiniModel(tmp, 'db/partial.xml', []);
      const order = await buildLiquibaseExecutionOrder(tmp, model);
      expect(order.partial).toBe(true);
      expect(order.partialReasons).toEqual(
        expect.arrayContaining([
          'changeset-contexts',
          'changeset-preconditions',
          'opaque-sql',
        ]),
      );
      const chronology = await buildSchemaChronology(tmp, model);
      expect(chronology.partial).toBe(true);
      expect(chronology.orderedChangesets[0]?.partial).toBe(true);
      expect(chronology.orderedChangesets[0]?.partialReasons).toEqual(
        expect.arrayContaining(['changeset-contexts', 'changeset-preconditions', 'opaque-sql']),
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('does not invent git dates outside a git repository', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-chrono-nogit-'));
    try {
      writeXml(
        tmp,
        'db/simple.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="1" author="a"><createTable tableName="T"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      const model = buildMiniModel(tmp, 'db/simple.xml', []);
      const chronology = await buildSchemaChronology(tmp, model, { includeGitDates: true });
      expect(chronology.orderedChangesets[0]?.git?.dateSource).toBe('none');
      expect(chronology.orderedChangesets[0]?.git?.commitDate).toBeUndefined();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});