import { SaxesParser } from 'saxes';

import type {
  LiquibaseChangelogFact,
  LiquibaseChangesetFact,
  LiquibaseOperationFact,
  LiquibaseOperationKind,
  ScanGap,
} from '../../model/index.js';
import {
  changelogNodeId,
  changesetNodeId,
  liquibaseOpNodeId,
} from '../../model/index.js';
import { sortLiquibaseOperationsInPlace } from '../liquibase-op-order.js';
import { flattenXmlAttributes, localNameFromQName } from './saxes-common.js';

export interface ParsedLiquibaseFile {
  changelog?: LiquibaseChangelogFact;
  changesets: LiquibaseChangesetFact[];
  operations: LiquibaseOperationFact[];
  gaps: ScanGap[];
}

const TABLE_OP_TAGS = new Set([
  'createTable',
  'addColumn',
  'dropColumn',
  'renameColumn',
  'modifyDataType',
  'addForeignKeyConstraint',
  'dropTable',
  'renameTable',
  'createIndex',
  'dropIndex',
]);

type StackFrame = {
  local: string;
  attrs: Record<string, string>;
  line: number;
  opFactId?: string;
  collectNestedColumns: boolean;
};

export function parseLiquibaseChangelogXml(
  source: string,
  repoRelativePath: string,
  moduleId: string,
): ParsedLiquibaseFile {
  const gaps: ScanGap[] = [];
  const changesets: LiquibaseChangesetFact[] = [];
  const operations: LiquibaseOperationFact[] = [];
  const opById = new Map<string, LiquibaseOperationFact>();

  let changelog: LiquibaseChangelogFact | undefined;
  const includes: LiquibaseChangelogFact['includes'] = [];
  let currentChangesetFactId: string | undefined;
  const stack: StackFrame[] = [];
  let parseFailed = false;

  const parser = new SaxesParser({ xmlns: true });

  parser.on('error', (err: Error) => {
    parseFailed = true;
    gaps.push({
      kind: 'parse-error',
      message: err.message,
      path: repoRelativePath,
    });
  });

  parser.on(
    'opentag',
    (tag: { name: string; local: string; attributes: Record<string, { value: string }> }) => {
      const line = parser.line;
      const local = tag.local || localNameFromQName(tag.name);
      const attrs = flattenXmlAttributes(tag.attributes);

      if (local === 'databaseChangeLog' && !changelog) {
        const changelogId = changelogNodeId(repoRelativePath);
        changelog = {
          id: changelogId,
          moduleId,
          file: repoRelativePath,
          includes: [],
          provenance: { file: repoRelativePath, line, confidence: 'explicit' },
        };
      }

      if (local === 'include' && changelog) {
        const incPath = attrs.file ?? attrs.path ?? '';
        if (incPath) {
          includes.push({
            path: incPath,
            relativeToChangelogFile: attrs.relativeToChangelogFile === 'true',
            provenance: { file: repoRelativePath, line, confidence: 'explicit' },
          });
        }
      }

      if (local === 'changeSet') {
        const csId = attrs.id ?? '';
        const author = attrs.author ?? '';
        const factId = changesetNodeId(repoRelativePath, csId, author);
        currentChangesetFactId = factId;
        changesets.push({
          id: factId,
          changelogId: changelogNodeId(repoRelativePath),
          changesetId: csId,
          author,
          file: repoRelativePath,
          line,
          moduleId,
          provenance: { file: repoRelativePath, line, confidence: 'explicit' },
        });
      }

      let opFactId: string | undefined;
      let collectNestedColumns = false;

      if (currentChangesetFactId && TABLE_OP_TAGS.has(local)) {
        const opIndex = operations.filter((o) => o.changesetFactId === currentChangesetFactId).length;
        opFactId = liquibaseOpNodeId(currentChangesetFactId, opIndex);
        const columnNames: string[] = [];
        let columnRename: LiquibaseOperationFact['columnRename'];
        if (local === 'dropColumn' || local === 'modifyDataType') {
          const col = attrs.columnName ?? attrs.newColumnName;
          if (col) {
            columnNames.push(col);
          }
        }
        if (local === 'renameColumn') {
          const from = attrs.oldColumnName ?? attrs.columnName;
          const to = attrs.newColumnName;
          if (from && to) {
            columnRename = { from, to };
          }
        }
        let tableRename: LiquibaseOperationFact['tableRename'];
        let tableName = attrs.tableName ?? attrs.table;
        if (local === 'renameTable') {
          const from = attrs.oldTableName;
          const to = attrs.newTableName;
          if (from && to) {
            tableRename = { from, to };
            tableName = to;
          }
        }
        const op: LiquibaseOperationFact = {
          id: opFactId,
          changesetFactId: currentChangesetFactId,
          kind: mapOperationKind(local),
          tableName,
          columnNames: columnNames.length > 0 ? columnNames : undefined,
          columnRename,
          tableRename,
          provenance: { file: repoRelativePath, line, confidence: 'explicit' },
          rawTag: local,
        };
        operations.push(op);
        opById.set(opFactId, op);
        collectNestedColumns = local === 'createTable' || local === 'addColumn';
      }

      if (local === 'column' && stack.length > 0) {
        const parent = stack[stack.length - 1];
        if (parent.collectNestedColumns && parent.opFactId) {
          const colName = attrs.name;
          if (colName) {
            const op = opById.get(parent.opFactId);
            if (op) {
              const cols = [...(op.columnNames ?? []), colName];
              op.columnNames = [...new Set(cols)];
            }
          }
        }
      }

      stack.push({
        local,
        attrs,
        line,
        opFactId,
        collectNestedColumns,
      });
    },
  );

  parser.on('closetag', (name: { local: string; name: string }) => {
    const local = name.local || localNameFromQName(name.name);
    const frame = stack.pop();
    if (!frame) {
      return;
    }
    if (local === 'changeSet') {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].local === 'changeSet') {
          currentChangesetFactId = changesets.find(
            (c) => c.provenance.line === stack[i].line,
          )?.id;
          return;
        }
      }
      currentChangesetFactId = undefined;
    }
  });

  parser.write(source).close();

  if (!parseFailed && changelog) {
    changelog.includes = includes;
  }

  changesets.sort((a, b) => a.id.localeCompare(b.id));
  sortLiquibaseOperationsInPlace(operations);

  return { changelog, changesets, operations, gaps };
}

function mapOperationKind(local: string): LiquibaseOperationKind {
  if (TABLE_OP_TAGS.has(local)) {
    return local as LiquibaseOperationKind;
  }
  if (local === 'sql') {
    return 'sql';
  }
  if (local === 'customChange') {
    return 'custom';
  }
  return 'other';
}