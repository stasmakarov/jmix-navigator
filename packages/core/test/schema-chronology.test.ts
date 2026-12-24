import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import type { ProjectScanResult } from '../src/model/project.js';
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
): ProjectScanResult {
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

  it('resolves classpath-absolute includeAll under src/main/resources recursively', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-chrono-cp-'));
    try {
      const rootFile = 'src/main/resources/online/acme/liquibase/changelog.xml';
      writeXml(
        tmp,
        rootFile,
        `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <includeAll path="/online/acme/liquibase/changelog"/>
</databaseChangeLog>`,
      );
      writeXml(
        tmp,
        'src/main/resources/online/acme/liquibase/changelog/010-init.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="init" author="a"><createTable tableName="A"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      writeXml(
        tmp,
        'src/main/resources/online/acme/liquibase/changelog/2026/020-more.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="more" author="b"><addColumn tableName="A"><column name="X" type="INT"/></addColumn></changeSet>
</databaseChangeLog>`,
      );
      const extra = [
        'src/main/resources/online/acme/liquibase/changelog/010-init.xml',
        'src/main/resources/online/acme/liquibase/changelog/2026/020-more.xml',
      ];
      const model = buildMiniModel(tmp, rootFile, extra);
      const order = await buildLiquibaseExecutionOrder(tmp, model);
      expect(order.changesets.map((c) => c.changesetId)).toEqual(['init', 'more']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects include paths that escape the workspace', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-chrono-escape-'));
    const ws = path.join(tmp, 'ws');
    try {
      mkdirSync(path.join(tmp, 'outside'), { recursive: true });
      writeXml(
        tmp,
        'outside/leaked.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="leak" author="x"><createTable tableName="LEAK"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      writeXml(
        ws,
        'db/root.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <include file="../../../outside/leaked.xml" relativeToChangelogFile="true"/>
  <changeSet id="safe" author="s"><createTable tableName="SAFE"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      const model = buildMiniModel(ws, 'db/root.xml', []);
      const order = await buildLiquibaseExecutionOrder(ws, model);
      expect(order.changesets.map((c) => c.changesetId)).toEqual(['safe']);
      expect(order.partialReasons).toEqual(
        expect.arrayContaining([expect.stringMatching(/^outside-workspace-include:/)]),
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('skips duplicate includes and ignores cursorignored changelog files', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-chrono-dedupe-'));
    try {
      writeFileSync(path.join(tmp, '.cursorignore'), 'secret/**\n', 'utf8');
      writeXml(
        tmp,
        'db/root.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <include file="dup.xml" relativeToChangelogFile="true"/>
  <include file="dup.xml" relativeToChangelogFile="true"/>
  <changeSet id="root" author="r"><createTable tableName="R"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      writeXml(
        tmp,
        'db/dup.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="dup" author="d"><createTable tableName="D"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      writeXml(
        tmp,
        'secret/hidden.xml',
        `<?xml version="1.0"?><databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="hidden" author="h"><createTable tableName="H"><column name="ID" type="INT"/></createTable></changeSet>
</databaseChangeLog>`,
      );
      const model = buildMiniModel(tmp, 'db/root.xml', ['db/dup.xml', 'secret/hidden.xml']);
      const order = await buildLiquibaseExecutionOrder(tmp, model);
      expect(order.changesets.map((c) => c.changesetId)).toEqual(['dup', 'root']);
      expect(order.changesets.filter((c) => c.changesetId === 'dup')).toHaveLength(1);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});