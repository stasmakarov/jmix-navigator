import { describe, expect, it } from 'vitest';

import { parseLiquibaseChangelogXml } from '../src/scanner/xml/parse-liquibase.js';

describe('parseLiquibaseChangelogXml', () => {
  it('extracts nested columns on createTable and addColumn', () => {
    const xml = `<?xml version="1.0"?>
<databaseChangeLog xmlns="http://www.liquibase.org/xml/ns/dbchangelog">
  <changeSet id="1" author="t">
    <createTable tableName="FOO">
      <column name="ID" type="UUID"/>
      <column name="NAME" type="VARCHAR(255)"/>
    </createTable>
    <addColumn tableName="BAR">
      <column name="EXTRA" type="INT"/>
    </addColumn>
    <dropColumn tableName="BAR" columnName="OLD"/>
  </changeSet>
</databaseChangeLog>`;
    const parsed = parseLiquibaseChangelogXml(xml, 'db/changelog.xml', 'module:t');
    expect(parsed.changesets).toHaveLength(1);
    const ops = parsed.operations;
    const create = ops.find((o) => o.kind === 'createTable');
    expect(create?.columnNames?.sort()).toEqual(['ID', 'NAME']);
    const add = ops.find((o) => o.kind === 'addColumn');
    expect(add?.columnNames).toEqual(['EXTRA']);
    const drop = ops.find((o) => o.kind === 'dropColumn');
    expect(drop?.columnNames).toEqual(['OLD']);
    expect(parsed.changesets[0].line).toBeGreaterThan(0);
  });
});