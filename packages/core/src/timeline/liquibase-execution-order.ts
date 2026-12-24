import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { SaxesParser } from 'saxes';

import { readTextFileOrNull } from '../discovery/read-text.js';
import { changesetNodeId } from '../model/index.js';
import type { LiquibaseOperationFact, ProjectScanResult } from '../model/index.js';
import { isFrameworkLiquibaseInclude } from '../scanner/liquibase-includes.js';
import { flattenXmlAttributes, localNameFromQName } from '../scanner/xml/saxes-common.js';

const STRUCTURAL_OP_TAGS = new Set([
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
  'sql',
  'customChange',
]);

export interface LiquibaseExecutionChangeset {
  orderIndex: number;
  changelogFile: string;
  changesetId: string;
  author: string;
  /** Stable node id (`liquibase-changeset:…`). */
  factId: string;
  contexts?: string;
  labels?: string;
  hasPreconditions: boolean;
  hasOpaqueSql: boolean;
  /** Operation kinds in document order (`rawSql` for `<sql>`, `customChange`, etc.). */
  operations: string[];
}

export interface LiquibaseExecutionOrderResult {
  changesets: LiquibaseExecutionChangeset[];
  partial: boolean;
  partialReasons: string[];
}

type ChangelogDirective =
  | { kind: 'include'; path: string; relativeToChangelogFile: boolean }
  | { kind: 'includeAll'; path: string; relativeToChangelogFile: boolean }
  | {
      kind: 'changeset';
      id: string;
      author: string;
      contexts?: string;
      labels?: string;
      hasPreconditions: boolean;
      hasOpaqueSql: boolean;
      operations: string[];
    };

function posixRelative(fromFile: string, includePath: string, relativeToChangelog: boolean): string {
  const normalized = includePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (relativeToChangelog) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), normalized));
  }
  return path.posix.normalize(normalized);
}

function mapOpKind(rawTag: string): string {
  if (rawTag === 'sql') {
    return 'rawSql';
  }
  return rawTag;
}

function parseChangelogDirectives(
  source: string,
  changelogFile: string,
  partialReasons: Set<string>,
): ChangelogDirective[] {
  const directives: ChangelogDirective[] = [];
  let current:
    | {
        id: string;
        author: string;
        contexts?: string;
        labels?: string;
        hasPreconditions: boolean;
        hasOpaqueSql: boolean;
        operations: string[];
      }
    | undefined;
  let inPreconditions = 0;

  const parser = new SaxesParser({ xmlns: true });
  parser.on('error', () => {
    partialReasons.add(`parse-error:${changelogFile}`);
  });

  parser.on(
    'opentag',
    (tag: { name: string; local: string; attributes: Record<string, { value: string }> }) => {
      const local = tag.local || localNameFromQName(tag.name);
      const attrs = flattenXmlAttributes(tag.attributes);

      if (local === 'preConditions' || local === 'preconditions') {
        inPreconditions += 1;
        if (current) {
          current.hasPreconditions = true;
        }
      }

      if (local === 'include') {
        const incPath = attrs.file ?? attrs.path ?? '';
        if (incPath) {
          directives.push({
            kind: 'include',
            path: incPath,
            relativeToChangelogFile: attrs.relativeToChangelogFile === 'true',
          });
        }
        return;
      }

      if (local === 'includeAll') {
        const incPath = attrs.path ?? attrs.filter ?? '.';
        directives.push({
          kind: 'includeAll',
          path: incPath,
          relativeToChangelogFile: attrs.relativeToChangelogFile === 'true',
        });
        partialReasons.add('include-all');
        return;
      }

      if (local === 'changeSet') {
        const csId = attrs.id ?? '';
        const author = attrs.author ?? '';
        if (attrs.context || attrs.contexts) {
          partialReasons.add('changeset-contexts');
        }
        if (attrs.labels) {
          partialReasons.add('changeset-labels');
        }
        current = {
          id: csId,
          author,
          contexts: attrs.context ? attrs.context : attrs.contexts,
          labels: attrs.labels,
          hasPreconditions: inPreconditions > 0,
          hasOpaqueSql: false,
          operations: [],
        };
        return;
      }

      if (!current) {
        return;
      }

      if (local === 'sql' || local === 'customChange') {
        current.hasOpaqueSql = true;
        current.operations.push(mapOpKind(local));
        partialReasons.add('opaque-sql');
        return;
      }

      if (STRUCTURAL_OP_TAGS.has(local)) {
        current.operations.push(mapOpKind(local));
      }
    },
  );

  parser.on('closetag', (name: { local: string; name: string }) => {
    const local = name.local || localNameFromQName(name.name);
    if (local === 'preConditions' || local === 'preconditions') {
      inPreconditions = Math.max(0, inPreconditions - 1);
    }
    if (local === 'changeSet' && current) {
      if (current.hasPreconditions) {
        partialReasons.add('changeset-preconditions');
      }
      directives.push({
        kind: 'changeset',
        ...current,
      });
      current = undefined;
    }
  });

  parser.write(source).close();
  return directives;
}

async function listIncludeAllFiles(
  workspaceRoot: string,
  changelogFile: string,
  includePath: string,
  relativeToChangelog: boolean,
): Promise<string[]> {
  const relDir = posixRelative(changelogFile, includePath, relativeToChangelog);
  const absDir = path.join(workspaceRoot, relDir);
  let entries;
  try {
    entries = await readdir(absDir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.xml'))
    .map((e) => path.posix.join(relDir, e.name.replace(/\\/g, '/')))
    .sort((a, b) => a.localeCompare(b));
}

interface WalkState {
  workspaceRoot: string;
  partialReasons: Set<string>;
  visiting: Set<string>;
  visitedFile: Set<string>;
  changesets: LiquibaseExecutionChangeset[];
  orderCounter: number;
  opKindsByFactId: Map<string, string[]>;
}

async function walkChangelogFile(changelogFile: string, state: WalkState): Promise<void> {
  const key = changelogFile.replace(/\\/g, '/');
  if (state.visiting.has(key)) {
    state.partialReasons.add(`include-cycle:${key}`);
    return;
  }

  const abs = path.join(state.workspaceRoot, key);
  const text = await readTextFileOrNull(abs);
  if (text === null) {
    state.partialReasons.add(`missing-changelog:${key}`);
    return;
  }

  state.visiting.add(key);
  const directives = parseChangelogDirectives(text, key, state.partialReasons);

  for (const directive of directives) {
    if (directive.kind === 'include') {
      const target = posixRelative(key, directive.path, directive.relativeToChangelogFile);
      if (isFrameworkLiquibaseInclude(directive.path) || target.startsWith('io/jmix/')) {
        continue;
      }
      const absTarget = path.join(state.workspaceRoot, target);
      const exists = await readTextFileOrNull(absTarget);
      if (exists === null) {
        state.partialReasons.add(`unresolved-include:${directive.path}`);
        continue;
      }
      await walkChangelogFile(target, state);
      continue;
    }

    if (directive.kind === 'includeAll') {
      const files = await listIncludeAllFiles(
        state.workspaceRoot,
        key,
        directive.path,
        directive.relativeToChangelogFile,
      );
      if (files.length === 0) {
        state.partialReasons.add(`empty-include-all:${directive.path}`);
      }
      for (const f of files) {
        await walkChangelogFile(f, state);
      }
      continue;
    }

    const factId = changesetNodeId(key, directive.id, directive.author);
    const opsFromModel = state.opKindsByFactId.get(factId);
    const operations =
      opsFromModel && opsFromModel.length > 0
        ? opsFromModel
        : directive.operations.length > 0
          ? directive.operations
          : [];
    const hasOpaqueSql =
      directive.hasOpaqueSql ||
      operations.some((o) => o === 'rawSql' || o === 'customChange');
    state.changesets.push({
      orderIndex: state.orderCounter,
      changelogFile: key,
      changesetId: directive.id,
      author: directive.author,
      factId,
      contexts: directive.contexts,
      labels: directive.labels,
      hasPreconditions: directive.hasPreconditions,
      hasOpaqueSql,
      operations,
    });
    state.orderCounter += 1;
  }

  state.visiting.delete(key);
  state.visitedFile.add(key);
}

function buildOpKindsByFactId(operations: LiquibaseOperationFact[]): Map<string, string[]> {
  const sorted = [...operations].sort((a, b) => {
    const ai = Number(a.id.split(':').pop() ?? '0');
    const bi = Number(b.id.split(':').pop() ?? '0');
    return ai - bi;
  });
  const map = new Map<string, string[]>();
  for (const op of sorted) {
    const list = map.get(op.changesetFactId) ?? [];
    list.push(mapOpKind(op.kind));
    map.set(op.changesetFactId, list);
  }
  return map;
}

function resolveRootChangelogs(model: ProjectScanResult): string[] {
  const allFiles = new Set(model.liquibaseChangelogs.map((c) => c.file.replace(/\\/g, '/')));
  const included = new Set<string>();

  for (const cl of model.liquibaseChangelogs) {
    for (const inc of cl.includes) {
      const target = posixRelative(
        cl.file.replace(/\\/g, '/'),
        inc.path,
        inc.relativeToChangelogFile === true,
      );
      if (!isFrameworkLiquibaseInclude(inc.path)) {
        included.add(target);
      }
    }
  }

  const roots = [...allFiles].filter((f) => !included.has(f));
  const storeRoots = model.dataStores
    .map((s) => {
      if (!s.liquibaseChangelogId) {
        return undefined;
      }
      return model.liquibaseChangelogs.find((c) => c.id === s.liquibaseChangelogId)?.file;
    })
    .filter((f): f is string => Boolean(f))
    .map((f) => f.replace(/\\/g, '/'));

  const pick = storeRoots.length > 0 ? storeRoots : roots;
  return [...new Set(pick)].sort((a, b) => a.localeCompare(b));
}

export async function buildLiquibaseExecutionOrder(
  workspaceRoot: string,
  model: ProjectScanResult,
): Promise<LiquibaseExecutionOrderResult> {
  const root = path.resolve(workspaceRoot);
  const partialReasons = new Set<string>();
  const state: WalkState = {
    workspaceRoot: root,
    partialReasons,
    visiting: new Set(),
    visitedFile: new Set(),
    changesets: [],
    orderCounter: 0,
    opKindsByFactId: buildOpKindsByFactId(model.liquibaseOperations),
  };

  const roots = resolveRootChangelogs(model);
  if (roots.length === 0 && model.liquibaseChangelogs.length > 0) {
    for (const cl of [...model.liquibaseChangelogs].sort((a, b) => a.file.localeCompare(b.file))) {
      await walkChangelogFile(cl.file.replace(/\\/g, '/'), state);
    }
  } else {
    for (const file of roots) {
      await walkChangelogFile(file, state);
    }
  }

  return {
    changesets: state.changesets,
    partial: partialReasons.size > 0,
    partialReasons: [...partialReasons].sort(),
  };
}