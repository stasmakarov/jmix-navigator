import type {
  GradleModuleInfo,
  LiquibaseChangelogFact,
  LiquibaseOperationFact,
} from '../model/index.js';
import { normalizeColumnName, normalizeTableName } from './table-names.js';

export interface LiquibaseTableState {
  columns: Set<string>;
  /** Table appeared in at least one parsed table operation. */
  tracked: boolean;
  opaque: boolean;
  moduleId: string;
}

export interface LiquibaseColumnModel {
  tables: Map<string, LiquibaseTableState>;
  moduleHasChangelog: Map<string, boolean>;
  projectHasAnyChangelog: boolean;
  hasUnresolvedInclude: boolean;
}

function tableKey(moduleId: string, tableName: string): string {
  return `${moduleId}\0${normalizeTableName(tableName)}`;
}

export function buildLiquibaseColumnModel(
  modules: GradleModuleInfo[],
  changelogs: LiquibaseChangelogFact[],
  operations: LiquibaseOperationFact[],
): LiquibaseColumnModel {
  const moduleHasChangelog = new Map<string, boolean>();
  for (const mod of modules) {
    moduleHasChangelog.set(mod.id, mod.discoveredFiles.liquibaseFiles.length > 0);
  }
  for (const cl of changelogs) {
    moduleHasChangelog.set(cl.moduleId, true);
  }

  let hasUnresolvedInclude = false;
  for (const cl of changelogs) {
    for (const inc of cl.includes) {
      if (!inc.resolvedFile) {
        hasUnresolvedInclude = true;
      }
    }
  }

  const tables = new Map<string, LiquibaseTableState>();

  const ensureTable = (moduleId: string, rawTable: string): LiquibaseTableState => {
    const key = tableKey(moduleId, rawTable);
    let state = tables.get(key);
    if (!state) {
      state = {
        columns: new Set(),
        tracked: false,
        opaque: false,
        moduleId,
      };
      tables.set(key, state);
    }
    return state;
  };

  const changesetModule = new Map<string, string>();
  for (const op of operations) {
    const cs = op.changesetFactId;
    if (!changesetModule.has(cs)) {
      changesetModule.set(cs, findModuleForChangeset(modules, op) ?? '');
    }
    const moduleId = changesetModule.get(cs) ?? '';
    if (!moduleId) {
      continue;
    }

    if (op.kind === 'sql' || op.kind === 'custom') {
      if (op.tableName) {
        ensureTable(moduleId, op.tableName).opaque = true;
      } else {
        for (const state of tables.values()) {
          if (state.moduleId === moduleId) {
            state.opaque = true;
          }
        }
      }
      continue;
    }

    if (!op.tableName) {
      continue;
    }

    const state = ensureTable(moduleId, op.tableName);

    if (op.kind === 'dropTable') {
      state.tracked = true;
      state.columns.clear();
      continue;
    }

    if (op.kind === 'renameTable') {
      state.tracked = true;
      continue;
    }

    if (
      op.kind === 'createTable' ||
      op.kind === 'addColumn' ||
      op.kind === 'dropColumn' ||
      op.kind === 'renameColumn' ||
      op.kind === 'modifyDataType'
    ) {
      state.tracked = true;
    }

    for (const col of op.columnNames ?? []) {
      state.columns.add(normalizeColumnName(col));
    }

    if (op.kind === 'dropColumn') {
      for (const col of op.columnNames ?? []) {
        state.columns.delete(normalizeColumnName(col));
      }
    }

    if (op.kind === 'renameColumn' && op.columnRename) {
      const from = normalizeColumnName(op.columnRename.from);
      const to = normalizeColumnName(op.columnRename.to);
      state.columns.delete(from);
      state.columns.add(to);
    }
  }

  return {
    tables,
    moduleHasChangelog,
    projectHasAnyChangelog: changelogs.length > 0 || operations.length > 0,
    hasUnresolvedInclude,
  };
}

function findModuleForChangeset(
  modules: GradleModuleInfo[],
  op: LiquibaseOperationFact,
): string | undefined {
  const file = op.provenance.file;
  for (const mod of modules) {
    if (file.startsWith(`${mod.directory}/`) || file === mod.directory) {
      return mod.id;
    }
  }
  return modules.find((m) => m.discoveredFiles.liquibaseFiles.includes(file))?.id;
}