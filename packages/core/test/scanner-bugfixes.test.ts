import { describe, expect, it } from 'vitest';

import { menuItemNodeId, menuConfigNodeId } from '../src/model/index.js';
import type { EntityFact, GradleModuleInfo, LiquibaseOperationFact } from '../src/model/index.js';
import { buildLiquibaseColumnModel } from '../src/resolver/liquibase-table-columns.js';
import {
  isFrameworkMessageKey,
  resolveMessageDictionaryKey,
} from '../src/resolver/msg-key-resolve.js';
import { resolveLiquibaseOperations } from '../src/resolver/resolve-liquibase.js';
import { resolveRoleModel } from '../src/resolver/resolve-roles.js';
import { compareLiquibaseOperationFacts } from '../src/scanner/liquibase-op-order.js';
import { parseLiquibaseChangelogXml } from '../src/scanner/xml/parse-liquibase.js';
import { parseMenuConfigXml } from '../src/scanner/xml/parse-menu-config.js';
import { aggregateScansFromCache } from '../src/discovery/file-parse-cache.js';
import type { FileParseEntry } from '../src/discovery/file-parse-cache.js';
import { sortLiquibaseOperationsInPlace } from '../src/scanner/liquibase-op-order.js';

const MODULE: GradleModuleInfo = {
  id: 'module:synth',
  projectPath: ':synth',
  name: 'synth',
  directory: 'synth',
  buildRoot: 'synth',
  discoveredFiles: {
    javaFiles: [],
    xmlResources: [],
    viewXmlFiles: [],
    liquibaseFiles: ['db/changelog.xml'],
    messageBundles: [],
    menuXmlFiles: [],
  },
};

describe('msg key resolution (Jmix group prefix)', () => {
  it('keeps dot-separated package prefix for relative msg:// keys', () => {
    const { key } = resolveMessageDictionaryKey('orderView.title', {
      defaultPackage: 'com.example.view.order',
    });
    expect(key).toBe('com.example.view.order/orderView.title');
  });

  it('normalizes slash-separated group fallback to dots', () => {
    const { key } = resolveMessageDictionaryKey('caption', {
      defaultPackage: 'com.example.view',
      messagesGroup: 'com/example/other',
    });
    expect(key).toBe('com.example.other/caption');
  });

  it('treats FlowUI built-in root keys as framework messages', () => {
    const builtIn = resolveMessageDictionaryKey('/actions.logout.text', {
      defaultPackage: 'com.app',
    });
    expect(builtIn.key).toBe('actions.logout.text');
    expect(isFrameworkMessageKey(builtIn.key)).toBe(true);
    expect(isFrameworkMessageKey('dialogs.confirm.title')).toBe(true);
    expect(isFrameworkMessageKey('validation.required')).toBe(true);
    expect(isFrameworkMessageKey('dateFormat')).toBe(true);
  });
});

describe('menu.xml <item> id fallback', () => {
  it('uses view attribute as item id when id is omitted', () => {
    const xml = `<?xml version="1.0"?>
<menu-config xmlns="http://jmix.io/schema/ui/menu">
  <item view="app_Order.list" title="msg://menu.orders"/>
</menu-config>`;
    const parsed = parseMenuConfigXml(xml, 'menu.xml', MODULE.id);
    expect(parsed.gaps.filter((g) => g.kind === 'unsupported-construct')).toHaveLength(0);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].itemId).toBe('app_Order.list');
    expect(parsed.items[0].viewId).toBe('app_Order.list');
  });

  it('resolves @MenuPolicy(menuIds) against view-derived item ids', () => {
    const menuConfigId = menuConfigNodeId(MODULE.id, 'menu.xml');
    const item = {
      id: menuItemNodeId(menuConfigId, 'app_Order.list'),
      menuConfigId,
      menuItemKind: 'item' as const,
      itemId: 'app_Order.list',
      orderIndex: 0,
      viewId: 'app_Order.list',
      provenance: { file: 'menu.xml', line: 2, confidence: 'explicit' as const },
    };
    const resolved = resolveRoleModel(
      {
        roles: [
          {
            id: 'role:r',
            moduleId: MODULE.id,
            fqn: 'com.synth.security.ReaderRole',
            code: 'reader',
            roleKind: 'resource',
            javaFile: 'ReaderRole.java',
            provenance: { file: 'ReaderRole.java', line: 1, confidence: 'explicit' },
          },
        ],
        roleEntityPolicies: [],
        roleEntityAttributePolicies: [],
        roleViewPolicies: [],
        roleMenuPolicies: [
          {
            id: 'role-policy:r:menu:0',
            roleId: 'role:r',
            menuIds: ['app_Order.list'],
            resolvedMenuItemIds: [],
            provenance: { file: 'ReaderRole.java', line: 5, confidence: 'explicit' },
          },
        ],
        roleJpqlPolicies: [],
        rolePredicatePolicies: [],
      },
      [],
      [],
      [item],
    );
    expect(resolved.roleMenuPolicies[0].resolvedMenuItemIds).toEqual(['app_Order.list']);
    expect(resolved.unresolved).toHaveLength(0);
  });
});

describe('Liquibase operation ordering', () => {
  function manyOpsXml(dropCount: number): string {
    const drops = Array.from({ length: dropCount }, (_, i) =>
      `<dropColumn tableName="TBL" columnName="C${i}"/>`,
    ).join('\n');
    return `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="multi" author="s">
    <createTable tableName="TBL"><column name="KEEP" type="INT"/><column name="OLD" type="INT"/></createTable>
    ${drops}
    <renameColumn tableName="TBL" oldColumnName="OLD" newColumnName="RENAMED"/>
  </changeSet>
</databaseChangeLog>`;
  }

  it('sorts operation indices numerically within a changeset', () => {
    const parsed = parseLiquibaseChangelogXml(manyOpsXml(11), 'db/changelog.xml', MODULE.id);
    const kinds = [...parsed.operations]
      .sort(compareLiquibaseOperationFacts)
      .map((o) => o.kind);
    const lastDrop = kinds.lastIndexOf('dropColumn');
    const renameIdx = kinds.indexOf('renameColumn');
    expect(lastDrop).toBeGreaterThanOrEqual(0);
    expect(renameIdx).toBeGreaterThan(lastDrop);
  });

  it('cold-style scan sort and parse-cache aggregation agree on liquibase operation order', () => {
    const xml = manyOpsXml(12);
    const changelogPath = 'synth/src/main/resources/db/changelog.xml';
    const module: GradleModuleInfo = {
      ...MODULE,
      discoveredFiles: {
        ...MODULE.discoveredFiles,
        liquibaseFiles: [changelogPath],
      },
    };
    const parsed = parseLiquibaseChangelogXml(xml, changelogPath, module.id);
    const coldStyleOps = [...parsed.operations];
    sortLiquibaseOperationsInPlace(coldStyleOps);
    const cache = new Map<string, FileParseEntry>([
      [
        changelogPath,
        { kind: 'liquibase', path: changelogPath, moduleId: module.id, parsed },
      ],
    ]);
    const fromCache = aggregateScansFromCache([module], cache);
    const cacheOps = fromCache.liquibaseScan.liquibaseOperations.map((o) => o.id);
    expect(cacheOps).toEqual(coldStyleOps.map((o) => o.id));
    const model = buildLiquibaseColumnModel(
      [module],
      fromCache.liquibaseScan.liquibaseChangelogs,
      fromCache.liquibaseScan.liquibaseOperations,
    );
    const tbl = model.tables.get(`module:synth\0tbl`);
    expect(tbl?.columns.has('renamed')).toBe(true);
    expect(tbl?.columns.has('old')).toBe(false);
  });
});

describe('Liquibase renameTable', () => {
  const entity: EntityFact = {
    id: 'entity:com.synth.Order',
    moduleId: MODULE.id,
    package: 'com.synth',
    fqn: 'com.synth.Order',
    entityName: 'synth_Order',
    javaFile: 'Order.java',
    provenance: { file: 'Order.java', line: 1, confidence: 'explicit' },
    tableName: 'ORDER_TBL',
    isMappedSuperclass: false,
    isEmbeddable: false,
    isDtoEntity: false,
  };

  it('extracts tableRename and replays columns onto the new table name', () => {
    const xml = `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="1" author="s">
    <createTable tableName="LEGACY_TBL">
      <column name="ID" type="UUID"/>
      <column name="NOTE" type="VARCHAR(255)"/>
    </createTable>
    <renameTable oldTableName="LEGACY_TBL" newTableName="ORDER_TBL"/>
    <addColumn tableName="ORDER_TBL"><column name="EXTRA" type="INT"/></addColumn>
  </changeSet>
</databaseChangeLog>`;
    const parsed = parseLiquibaseChangelogXml(xml, 'db/changelog.xml', MODULE.id);
    const rename = parsed.operations.find((o) => o.kind === 'renameTable');
    expect(rename?.tableName).toBe('ORDER_TBL');
    expect(rename?.tableRename).toEqual({ from: 'LEGACY_TBL', to: 'ORDER_TBL' });

    const model = buildLiquibaseColumnModel([MODULE], parsed.changelog ? [parsed.changelog] : [], parsed.operations);
    const orderState = model.tables.get(`module:synth\0order_tbl`);
    expect(orderState?.columns.has('id')).toBe(true);
    expect(orderState?.columns.has('note')).toBe(true);
    expect(orderState?.columns.has('extra')).toBe(true);

    const linked = resolveLiquibaseOperations(parsed.operations, [entity]);
    const createOnLegacy = linked.find((o) => o.kind === 'createTable');
    expect(createOnLegacy?.entityId).toBe(entity.id);
    expect(linked.find((o) => o.kind === 'renameTable')?.entityId).toBe(entity.id);
  });

  it('ignores framework classpath includes when detecting unresolved includes', () => {
    const xml = `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <include file="/io/jmix/data/liquibase/changelog.xml"/>
  <include file="com/example/missing.xml"/>
  <changeSet id="1" author="s">
    <createTable tableName="X"><column name="ID" type="INT"/></createTable>
  </changeSet>
</databaseChangeLog>`;
    const parsed = parseLiquibaseChangelogXml(xml, 'changelog.xml', MODULE.id);
    expect(parsed.changelog?.includes).toHaveLength(2);
    const model = buildLiquibaseColumnModel([MODULE], parsed.changelog ? [parsed.changelog] : [], parsed.operations);
    expect(model.hasUnresolvedInclude).toBe(true);
    const frameworkOnly = buildLiquibaseColumnModel(
      [MODULE],
      [
        {
          id: 'liquibase-changelog:root.xml',
          moduleId: MODULE.id,
          file: 'root.xml',
          includes: [{ path: '/io/jmix/flowui/liquibase/changelog.xml', provenance: { file: 'root.xml', line: 1, confidence: 'explicit' } }],
          provenance: { file: 'root.xml', line: 1, confidence: 'explicit' },
        },
      ],
      [],
    );
    expect(frameworkOnly.hasUnresolvedInclude).toBe(false);
  });
});

function assertOpOrder(ops: LiquibaseOperationFact[]): void {
  for (let i = 1; i < ops.length; i++) {
    expect(compareLiquibaseOperationFacts(ops[i - 1], ops[i])).toBeLessThanOrEqual(0);
  }
}

describe('liquibase op comparator stability', () => {
  it('orders :10 after :9 on the same changeset', () => {
    const cs = 'liquibase-changeset:db/a.xml#1:auth';
    const mk = (idx: number): LiquibaseOperationFact => ({
      id: `liquibase-op:${cs}:${idx}`,
      changesetFactId: cs,
      kind: 'dropColumn',
      provenance: { file: 'db/a.xml', line: 1, confidence: 'explicit' },
    });
    const ops = [mk(10), mk(2), mk(12), mk(6)].sort(compareLiquibaseOperationFacts);
    assertOpOrder(ops);
    expect(ops.map((o) => Number(o.id.split(':').pop()))).toEqual([2, 6, 10, 12]);
  });
});