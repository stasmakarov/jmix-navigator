import fs from 'node:fs';
import path from 'node:path';
import { SaxesParser } from 'saxes';

import type { CursorIgnoreRules } from '../context/cursorignore.js';
import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { changesetNodeId } from '../model/index.js';
import type { LiquibaseOperationFact, ProjectScanResult } from '../model/index.js';
import { isFrameworkLiquibaseInclude } from '../scanner/liquibase-includes.js';
import { flattenXmlAttributes, localNameFromQName } from '../scanner/xml/saxes-common.js';
import {
  buildIncludePathCandidates,
  collectModuleResourceRoots,
  ensureInsideWorkspace,
} from './liquibase-include-paths.js';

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

export interface BuildLiquibaseExecutionOrderOptions {
  respectCursorIgnore?: boolean;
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

interface WalkState {
  workspaceRoot: string;
  resourceRoots: string[];
  partialReasons: Set<string>;
  visiting: Set<string>;
  visitedFile: Set<string>;
  changesets: LiquibaseExecutionChangeset[];
  orderCounter: number;
  opKindsByFactId: Map<string, string[]>;
  cursorRules?: CursorIgnoreRules;
}

function recordOutsideWorkspace(state: WalkState, rawPath: string): void {
  state.partialReasons.add(`outside-workspace-include:${rawPath}`);
}

function resolveReadableRepoPath(
  state: WalkState,
  rawPath: string,
  changelogFile: string,
  relativeToChangelogFile: boolean,
  kind: 'file' | 'directory',
): string | undefined {
  if (isFrameworkLiquibaseInclude(rawPath)) {
    return undefined;
  }
  const candidates = buildIncludePathCandidates(
    rawPath,
    changelogFile,
    relativeToChangelogFile,
    state.resourceRoots,
  );
  let sawOutside = false;
  for (const candidate of candidates) {
    const inside = ensureInsideWorkspace(state.workspaceRoot, candidate);
    if (!inside.ok) {
      sawOutside = true;
      continue;
    }
    const canonical = inside.canonical;
    if (state.cursorRules && isPathIgnored(canonical, state.cursorRules)) {
      continue;
    }
    const abs = path.join(state.workspaceRoot, canonical);
    try {
      const stat = fs.lstatSync(abs);
      if (stat.isSymbolicLink()) {
        continue;
      }
      if (kind === 'file' && stat.isFile()) {
        return canonical;
      }
      if (kind === 'directory' && stat.isDirectory()) {
        return canonical;
      }
      if (kind === 'file' && stat.isDirectory()) {
        const withXml = path.posix.join(canonical, 'changelog.xml');
        const insideXml = ensureInsideWorkspace(state.workspaceRoot, withXml);
        if (insideXml.ok) {
          const absXml = path.join(state.workspaceRoot, insideXml.canonical);
          if (fs.existsSync(absXml) && fs.lstatSync(absXml).isFile()) {
            return insideXml.canonical;
          }
        }
      }
    } catch {
      // try next candidate
    }
  }
  if (sawOutside) {
    recordOutsideWorkspace(state, rawPath);
  }
  return undefined;
}

function listIncludeAllFilesRecursive(state: WalkState, relDir: string, rawPath: string): string[] {
  const inside = ensureInsideWorkspace(state.workspaceRoot, relDir);
  if (!inside.ok) {
    recordOutsideWorkspace(state, rawPath);
    return [];
  }
  const dir = inside.canonical;
  if (state.cursorRules && isPathIgnored(dir, state.cursorRules)) {
    return [];
  }

  const out: string[] = [];
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (state.cursorRules && isPathIgnored(current, state.cursorRules)) {
      continue;
    }
    const abs = path.join(state.workspaceRoot, current);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        continue;
      }
      const childRel = path.posix.join(current, entry.name.replace(/\\/g, '/'));
      const childInside = ensureInsideWorkspace(state.workspaceRoot, childRel);
      if (!childInside.ok) {
        recordOutsideWorkspace(state, rawPath);
        continue;
      }
      const child = childInside.canonical;
      if (state.cursorRules && isPathIgnored(child, state.cursorRules)) {
        continue;
      }
      if (entry.isDirectory()) {
        stack.push(child);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.xml')) {
        out.push(child);
      }
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}

async function walkChangelogFile(changelogFile: string, state: WalkState): Promise<void> {
  const key = changelogFile.replace(/\\/g, '/');

  if (state.visitedFile.has(key)) {
    return;
  }
  if (state.visiting.has(key)) {
    state.partialReasons.add(`include-cycle:${key}`);
    return;
  }

  if (state.cursorRules && isPathIgnored(key, state.cursorRules)) {
    return;
  }

  const inside = ensureInsideWorkspace(state.workspaceRoot, key);
  if (!inside.ok) {
    state.partialReasons.add(`outside-workspace-include:${key}`);
    return;
  }

  const abs = path.join(state.workspaceRoot, inside.canonical);
  const text = await readTextFileOrNull(abs);
  if (text === null) {
    state.partialReasons.add(`missing-changelog:${key}`);
    return;
  }

  state.visiting.add(key);
  const directives = parseChangelogDirectives(text, key, state.partialReasons);

  for (const directive of directives) {
    if (directive.kind === 'include') {
      const target =
        resolveReadableRepoPath(
          state,
          directive.path,
          key,
          directive.relativeToChangelogFile,
          'file',
        ) ??
        resolveReadableRepoPath(
          state,
          `${directive.path.replace(/\\/g, '/').replace(/\/+$/, '')}.xml`,
          key,
          directive.relativeToChangelogFile,
          'file',
        );
      if (!target) {
        if (!state.partialReasons.has(`outside-workspace-include:${directive.path}`)) {
          state.partialReasons.add(`unresolved-include:${directive.path}`);
        }
        continue;
      }
      await walkChangelogFile(target, state);
      continue;
    }

    if (directive.kind === 'includeAll') {
      const dir = resolveReadableRepoPath(
        state,
        directive.path,
        key,
        directive.relativeToChangelogFile,
        'directory',
      );
      if (!dir) {
        if (!state.partialReasons.has(`outside-workspace-include:${directive.path}`)) {
          state.partialReasons.add(`unresolved-include:${directive.path}`);
        }
        continue;
      }
      const files = listIncludeAllFilesRecursive(state, dir, directive.path);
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

function resolveIncludeTargetForGraph(
  rawPath: string,
  changelogFile: string,
  relativeToChangelogFile: boolean,
  resourceRoots: string[],
  workspaceRoot: string,
): string | undefined {
  const candidates = buildIncludePathCandidates(
    rawPath,
    changelogFile,
    relativeToChangelogFile,
    resourceRoots,
  );
  for (const c of candidates) {
    const inside = ensureInsideWorkspace(workspaceRoot, c);
    if (!inside.ok) {
      continue;
    }
    if (fs.existsSync(path.join(workspaceRoot, inside.canonical))) {
      return inside.canonical;
    }
  }
  return undefined;
}

function resolveRootChangelogs(model: ProjectScanResult, workspaceRoot: string): string[] {
  const resourceRoots = collectModuleResourceRoots(model);
  const allFiles = new Set(model.liquibaseChangelogs.map((c) => c.file.replace(/\\/g, '/')));
  const included = new Set<string>();

  for (const cl of model.liquibaseChangelogs) {
    const changelogFile = cl.file.replace(/\\/g, '/');
    for (const inc of cl.includes) {
      if (isFrameworkLiquibaseInclude(inc.path)) {
        continue;
      }
      const target = resolveIncludeTargetForGraph(
        inc.path,
        changelogFile,
        inc.relativeToChangelogFile === true,
        resourceRoots,
        workspaceRoot,
      );
      if (target) {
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
  options: BuildLiquibaseExecutionOrderOptions = {},
): Promise<LiquibaseExecutionOrderResult> {
  const root = path.resolve(workspaceRoot);
  const respectCursorIgnore = options.respectCursorIgnore !== false;
  const partialReasons = new Set<string>();
  const state: WalkState = {
    workspaceRoot: root,
    resourceRoots: collectModuleResourceRoots(model),
    partialReasons,
    visiting: new Set(),
    visitedFile: new Set(),
    changesets: [],
    orderCounter: 0,
    opKindsByFactId: buildOpKindsByFactId(model.liquibaseOperations),
    cursorRules: respectCursorIgnore ? loadCursorIgnoreRules(root) : undefined,
  };

  const roots = resolveRootChangelogs(model, root);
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