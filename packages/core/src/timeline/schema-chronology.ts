import path from 'node:path';

import type { AttributeFact, EntityFact, ProjectScanResult } from '../model/index.js';
import { normalizeColumnName, normalizeTableName } from '../resolver/table-names.js';
import type { GitChangesetDateInfo } from './git-helpers.js';
import { lookupChangesetGitDates } from './git-helpers.js';
import {
  buildLiquibaseExecutionOrder,
  type LiquibaseExecutionChangeset,
} from './liquibase-execution-order.js';

export interface SchemaChronologyChangesetEntry extends LiquibaseExecutionChangeset {
  partial: boolean;
  partialReasons: string[];
  git?: GitChangesetDateInfo;
}

export interface SchemaChronologyTable {
  /** Normalized table name as of the end of the timeline walk. */
  tableName: string;
  /** Human-friendly table name from the latest touching operation when available. */
  displayTableName: string;
  entityId?: string;
  entityFqn?: string;
  changesets: SchemaChronologyChangesetEntry[];
  /** Persistent attributes on the linked entity with no known Liquibase column declaration. */
  entityColumnsWithoutChangelog: Array<{ attributeId: string; name: string; columnName?: string }>;
}

export interface SchemaChronologyResult {
  partial: boolean;
  partialReasons: string[];
  tables: SchemaChronologyTable[];
  /** Execution-ordered global changeset list (same order as changelog walk). */
  orderedChangesets: SchemaChronologyChangesetEntry[];
}

export interface BuildSchemaChronologyOptions {
  includeGitDates?: boolean;
  /** Use last commit touching the changeset signature when git dates are enabled. */
  gitDateMode?: 'first' | 'last';
  timeoutMs?: number;
  respectCursorIgnore?: boolean;
}

function changesetPartialReasons(cs: LiquibaseExecutionChangeset): string[] {
  const reasons: string[] = [];
  if (cs.contexts) {
    reasons.push('changeset-contexts');
  }
  if (cs.labels) {
    reasons.push('changeset-labels');
  }
  if (cs.hasPreconditions) {
    reasons.push('changeset-preconditions');
  }
  if (cs.hasOpaqueSql) {
    reasons.push('opaque-sql');
  }
  return reasons;
}

function collectTablesTouched(
  model: ProjectScanResult,
  cs: LiquibaseExecutionChangeset,
  renameForward: Map<string, string>,
): string[] {
  const tables = new Set<string>();
  const ops = model.liquibaseOperations.filter((o) => o.changesetFactId === cs.factId);
  if (ops.length === 0) {
    return tables.size > 0 ? [...tables] : [];
  }
  const sorted = [...ops].sort((a, b) => {
    const ai = Number(a.id.split(':').pop() ?? '0');
    const bi = Number(b.id.split(':').pop() ?? '0');
    return ai - bi;
  });
  for (const op of sorted) {
    const table = op.tableName;
    if (op.kind === 'renameTable' && op.tableRename) {
      const from = normalizeTableName(op.tableRename.from);
      const to = normalizeTableName(op.tableRename.to);
      renameForward.set(from, to);
      tables.add(to);
      continue;
    }
    if (table) {
      let current = normalizeTableName(table);
      const seen = new Set<string>();
      while (renameForward.has(current) && !seen.has(current)) {
        seen.add(current);
        current = renameForward.get(current) ?? current;
      }
      tables.add(current);
    }
  }
  return [...tables];
}

function resolveEntityForTable(
  entities: EntityFact[],
  tableKey: string,
  renameForward: Map<string, string>,
): { entityId?: string; entityFqn?: string } {
  let current = tableKey;
  const seen = new Set<string>();
  while (true) {
    const entity = entities.find((e) => {
      if (!e.tableName) {
        return false;
      }
      return normalizeTableName(e.tableName) === current;
    });
    if (entity) {
      return { entityId: entity.id, entityFqn: entity.fqn };
    }
    if (seen.has(current)) {
      break;
    }
    seen.add(current);
    const nextBack = [...renameForward.entries()].find(([, to]) => to === current)?.[0];
    if (!nextBack) {
      break;
    }
    current = nextBack;
  }
  return {};
}

function entityColumnsMissingFromLiquibase(
  entityId: string | undefined,
  attributes: AttributeFact[],
  model: ProjectScanResult,
): SchemaChronologyTable['entityColumnsWithoutChangelog'] {
  if (!entityId) {
    return [];
  }
  const entityAttrs = attributes.filter((a) => a.entityId === entityId && !a.transient && !a.embedded);
  const knownColumns = new Set<string>();
  for (const op of model.liquibaseOperations) {
    if (op.entityId !== entityId) {
      continue;
    }
    for (const col of op.columnNames ?? []) {
      knownColumns.add(normalizeColumnName(col));
    }
  }
  const missing: SchemaChronologyTable['entityColumnsWithoutChangelog'] = [];
  for (const attr of entityAttrs) {
    if (attr.isId || attr.version || attr.deletedBy) {
      continue;
    }
    const col = attr.columnName ? normalizeColumnName(attr.columnName) : undefined;
    if (col && knownColumns.has(col)) {
      continue;
    }
    if (!col && !attr.columnName) {
      missing.push({ attributeId: attr.id, name: attr.name });
      continue;
    }
    if (col && !knownColumns.has(col)) {
      missing.push({ attributeId: attr.id, name: attr.name, columnName: attr.columnName });
    }
  }
  missing.sort((a, b) => a.name.localeCompare(b.name));
  return missing;
}

export async function buildSchemaChronology(
  projectRoot: string,
  model: ProjectScanResult,
  options: BuildSchemaChronologyOptions = {},
): Promise<SchemaChronologyResult> {
  const root = path.resolve(projectRoot);
  const execution = await buildLiquibaseExecutionOrder(root, model, {
    respectCursorIgnore: options.respectCursorIgnore,
  });
  const globalPartialReasons = new Set<string>(execution.partialReasons);
  const renameForward = new Map<string, string>();
  const tables = new Map<string, { display: string; changesets: SchemaChronologyChangesetEntry[] }>();

  const ordered: SchemaChronologyChangesetEntry[] = [];
  const gitMode = options.gitDateMode ?? 'first';

  for (const cs of execution.changesets) {
    const csPartial = changesetPartialReasons(cs);
    for (const r of csPartial) {
      globalPartialReasons.add(r);
    }
  }

  for (const cs of execution.changesets) {
    const csPartialReasons = changesetPartialReasons(cs);
    let git: GitChangesetDateInfo | undefined;
    if (options.includeGitDates) {
      git = await lookupChangesetGitDates(
        root,
        cs.changelogFile,
        cs.changesetId,
        cs.author,
        gitMode,
        options.timeoutMs,
      );
    }
    const entry: SchemaChronologyChangesetEntry = {
      ...cs,
      partial: csPartialReasons.length > 0,
      partialReasons: csPartialReasons.sort(),
      git,
    };
    ordered.push(entry);

    const touched = collectTablesTouched(model, cs, renameForward);
    for (const tableKey of touched) {
      let bucket = tables.get(tableKey);
      if (!bucket) {
        const ops = model.liquibaseOperations.filter((o) => o.changesetFactId === cs.factId);
        const display =
          ops.find((o) => o.tableName)?.tableName ??
          tableKey;
        bucket = { display, changesets: [] };
        tables.set(tableKey, bucket);
      }
      bucket.changesets.push(entry);
    }
  }

  const tableList: SchemaChronologyTable[] = [...tables.entries()]
    .map(([tableKey, bucket]) => {
      const { entityId, entityFqn } = resolveEntityForTable(model.entities, tableKey, renameForward);
      return {
        tableName: tableKey,
        displayTableName: bucket.display,
        entityId,
        entityFqn,
        changesets: bucket.changesets,
        entityColumnsWithoutChangelog: entityColumnsMissingFromLiquibase(
          entityId,
          model.attributes,
          model,
        ),
      };
    })
    .sort((a, b) => a.tableName.localeCompare(b.tableName));

  return {
    partial: globalPartialReasons.size > 0,
    partialReasons: [...globalPartialReasons].sort(),
    tables: tableList,
    orderedChangesets: ordered,
  };
}