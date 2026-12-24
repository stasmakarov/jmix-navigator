import path from 'node:path';

import { scanProject } from '../discovery/scan-project.js';
import type {
  AttributeFact,
  EntityFact,
  MenuItemFact,
  ProjectScanResult,
  RelationFact,
  RoleEntityAttributePolicyFact,
  RoleEntityPolicyFact,
  RoleFact,
  RoleJpqlRowLevelPolicyFact,
  RoleMenuPolicyFact,
  RolePredicateRowLevelPolicyFact,
  RoleSpecificPolicyFact,
  RoleViewPolicyFact,
  ViewFact,
} from '../model/index.js';
import { SCHEMA_VERSION } from '../model/schema.js';
import {
  filterScanResultForCursorIgnore,
  loadProjectCursorIgnoreRules,
} from './filter-scan-cursorignore.js';
import {
  assertValidGitRef,
  resolveGitCommit,
  withGitArchiveDirectory,
} from './git-helpers.js';

export interface SemanticDiffListChange<T> {
  added: T[];
  removed: T[];
  modified: Array<{ id: string; before: T; after: T; changes: string[] }>;
}

export interface EntitySemanticDelta {
  attributesAdded: string[];
  attributesRemoved: string[];
  attributesModified: string[];
  relationsAdded: string[];
  relationsRemoved: string[];
  relationsModified: string[];
}

export interface SemanticDiffResult {
  schemaVersion: typeof SCHEMA_VERSION;
  baseRef: string;
  headRef: string;
  baseCommit?: string;
  headCommit?: string;
  entities: SemanticDiffListChange<EntityFact> & { deltas: Map<string, EntitySemanticDelta> };
  views: SemanticDiffListChange<ViewFact>;
  roles: SemanticDiffListChange<RoleFact>;
  menuItems: SemanticDiffListChange<MenuItemFact>;
  liquibaseChangesets: SemanticDiffListChange<{ id: string; changesetId: string; author: string; file: string }>;
  services: { added: Array<{ id: string; fqn: string }>; removed: Array<{ id: string; fqn: string }> };
  summary: {
    entities: { added: number; removed: number; modified: number };
    views: { added: number; removed: number; modified: number };
    roles: { added: number; removed: number; modified: number };
    menuItems: { added: number; removed: number; modified: number };
    liquibaseChangesets: { added: number; removed: number; modified: number };
    services: { added: number; removed: number };
  };
}

export interface BuildSemanticDiffOptions {
  baseRef: string;
  headRef?: string;
  currentModel?: ProjectScanResult;
  timeoutMs?: number;
  respectCursorIgnore?: boolean;
}

async function scanProjectWithCursorIgnore(
  scanRoot: string,
  respectCursorIgnore: boolean,
): Promise<ProjectScanResult> {
  const scan = await scanProject(scanRoot);
  if (!respectCursorIgnore) {
    return scan;
  }
  const rules = loadProjectCursorIgnoreRules(scanRoot);
  return filterScanResultForCursorIgnore(scan, rules);
}

function indexById<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((i) => [i.id, i]));
}

function diffIds<T extends { id: string }>(
  base: Map<string, T>,
  head: Map<string, T>,
  equals: (a: T, b: T) => string[],
): SemanticDiffListChange<T> {
  const added: T[] = [];
  const removed: T[] = [];
  const modified: Array<{ id: string; before: T; after: T; changes: string[] }> = [];

  for (const [id, item] of head) {
    if (!base.has(id)) {
      added.push(item);
    }
  }
  for (const [id, item] of base) {
    if (!head.has(id)) {
      removed.push(item);
    }
  }
  for (const [id, after] of head) {
    const before = base.get(id);
    if (!before) {
      continue;
    }
    const changes = equals(before, after);
    if (changes.length > 0) {
      modified.push({ id, before, after, changes });
    }
  }

  const sortById = <U extends { id: string }>(arr: U[]) =>
    [...arr].sort((a, b) => a.id.localeCompare(b.id));

  return {
    added: sortById(added),
    removed: sortById(removed),
    modified: modified.sort((a, b) => a.id.localeCompare(b.id)),
  };
}

function entityEquals(a: EntityFact, b: EntityFact): string[] {
  const changes: string[] = [];
  if (a.fqn !== b.fqn) {
    changes.push('fqn');
  }
  if (a.entityName !== b.entityName) {
    changes.push('entityName');
  }
  if (a.tableName !== b.tableName) {
    changes.push('tableName');
  }
  if (a.isMappedSuperclass !== b.isMappedSuperclass) {
    changes.push('isMappedSuperclass');
  }
  return changes;
}

function entitySemanticDelta(
  entityId: string,
  baseAttrs: AttributeFact[],
  headAttrs: AttributeFact[],
  baseRels: RelationFact[],
  headRels: RelationFact[],
): EntitySemanticDelta {
  const baseAttrIds = new Set(baseAttrs.filter((a) => a.entityId === entityId).map((a) => a.id));
  const headAttrIds = new Set(headAttrs.filter((a) => a.entityId === entityId).map((a) => a.id));
  const attributesAdded = [...headAttrIds].filter((id) => !baseAttrIds.has(id)).sort();
  const attributesRemoved = [...baseAttrIds].filter((id) => !headAttrIds.has(id)).sort();
  const attributesModified: string[] = [];
  for (const id of headAttrIds) {
    if (!baseAttrIds.has(id)) {
      continue;
    }
    const before = baseAttrs.find((a) => a.id === id);
    const after = headAttrs.find((a) => a.id === id);
    if (!before || !after) {
      continue;
    }
    if (
      before.javaType !== after.javaType ||
      before.columnName !== after.columnName ||
      before.notNull !== after.notNull ||
      before.composition !== after.composition
    ) {
      attributesModified.push(id);
    }
  }

  const baseRelIds = new Set(baseRels.filter((r) => r.entityId === entityId).map((r) => r.id));
  const headRelIds = new Set(headRels.filter((r) => r.entityId === entityId).map((r) => r.id));
  const relationsAdded = [...headRelIds].filter((id) => !baseRelIds.has(id)).sort();
  const relationsRemoved = [...baseRelIds].filter((id) => !headRelIds.has(id)).sort();
  const relationsModified: string[] = [];
  for (const id of headRelIds) {
    if (!baseRelIds.has(id)) {
      continue;
    }
    const before = baseRels.find((r) => r.id === id);
    const after = headRels.find((r) => r.id === id);
    if (!before || !after) {
      continue;
    }
    if (
      before.kind !== after.kind ||
      before.targetEntityFqn !== after.targetEntityFqn ||
      before.mappedBy !== after.mappedBy
    ) {
      relationsModified.push(id);
    }
  }

  return {
    attributesAdded,
    attributesRemoved,
    attributesModified: attributesModified.sort(),
    relationsAdded,
    relationsRemoved,
    relationsModified: relationsModified.sort(),
  };
}

function viewEquals(a: ViewFact, b: ViewFact): string[] {
  const changes: string[] = [];
  if (a.viewId !== b.viewId) {
    changes.push('viewId');
  }
  if (a.controllerFqn !== b.controllerFqn) {
    changes.push('controllerFqn');
  }
  if (a.descriptorPath !== b.descriptorPath) {
    changes.push('descriptorPath');
  }
  if (a.route !== b.route) {
    changes.push('route');
  }
  if (a.standardViewKind !== b.standardViewKind) {
    changes.push('standardViewKind');
  }
  return changes;
}

function roleFingerprint(
  roleId: string,
  role: RoleFact,
  policies: {
    entity: RoleEntityPolicyFact[];
    entityAttr: RoleEntityAttributePolicyFact[];
    view: RoleViewPolicyFact[];
    menu: RoleMenuPolicyFact[];
    specific: RoleSpecificPolicyFact[];
    jpql: RoleJpqlRowLevelPolicyFact[];
    predicate: RolePredicateRowLevelPolicyFact[];
  },
): string {
  const pick = <T extends { roleId: string }>(items: T[]) =>
    items
      .filter((p) => p.roleId === roleId)
      .map((p) => JSON.stringify(p))
      .sort()
      .join('|');
  return JSON.stringify({
    role: { code: role.code, name: role.name, scope: role.scope, roleKind: role.roleKind },
    entity: pick(policies.entity),
    entityAttr: pick(policies.entityAttr),
    view: pick(policies.view),
    menu: pick(policies.menu),
    specific: pick(policies.specific),
    jpql: pick(policies.jpql),
    predicate: pick(policies.predicate),
  });
}

function roleEquals(
  a: RoleFact,
  b: RoleFact,
  baseModel: ProjectScanResult,
  headModel: ProjectScanResult,
): string[] {
  const baseFp = roleFingerprint(a.id, a, {
    entity: baseModel.roleEntityPolicies,
    entityAttr: baseModel.roleEntityAttributePolicies,
    view: baseModel.roleViewPolicies,
    menu: baseModel.roleMenuPolicies,
    specific: baseModel.roleSpecificPolicies,
    jpql: baseModel.roleJpqlPolicies,
    predicate: baseModel.rolePredicatePolicies,
  });
  const headFp = roleFingerprint(b.id, b, {
    entity: headModel.roleEntityPolicies,
    entityAttr: headModel.roleEntityAttributePolicies,
    view: headModel.roleViewPolicies,
    menu: headModel.roleMenuPolicies,
    specific: headModel.roleSpecificPolicies,
    jpql: headModel.roleJpqlPolicies,
    predicate: headModel.rolePredicatePolicies,
  });
  return baseFp === headFp ? [] : ['policies'];
}

function menuItemEquals(a: MenuItemFact, b: MenuItemFact): string[] {
  const changes: string[] = [];
  if (a.itemId !== b.itemId) {
    changes.push('itemId');
  }
  if (a.viewId !== b.viewId || a.resolvedViewId !== b.resolvedViewId) {
    changes.push('viewTarget');
  }
  if (a.title !== b.title) {
    changes.push('title');
  }
  if (a.orderIndex !== b.orderIndex) {
    changes.push('orderIndex');
  }
  if (a.parentItemId !== b.parentItemId) {
    changes.push('parentItemId');
  }
  return changes;
}

function changesetEquals(
  a: { id: string; changesetId: string; author: string; file: string },
  b: { id: string; changesetId: string; author: string; file: string },
  baseOps: ProjectScanResult,
  headOps: ProjectScanResult,
): string[] {
  const baseList = baseOps.liquibaseOperations
    .filter((o) => o.changesetFactId === a.id)
    .map((o) => `${o.kind}:${o.tableName ?? ''}:${(o.columnNames ?? []).join(',')}`);
  const headList = headOps.liquibaseOperations
    .filter((o) => o.changesetFactId === b.id)
    .map((o) => `${o.kind}:${o.tableName ?? ''}:${(o.columnNames ?? []).join(',')}`);
  const changes: string[] = [];
  if (a.changesetId !== b.changesetId) {
    changes.push('changesetId');
  }
  if (a.author !== b.author) {
    changes.push('author');
  }
  if (a.file !== b.file) {
    changes.push('file');
  }
  if (baseList.join('|') !== headList.join('|')) {
    changes.push('operations');
  }
  return changes;
}

function serviceBeans(model: ProjectScanResult): Array<{ id: string; fqn: string }> {
  return model.beans
    .filter((b) => b.stereotype === 'service')
    .map((b) => ({ id: b.id, fqn: b.fqn }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export async function buildSemanticDiff(
  projectRoot: string,
  options: BuildSemanticDiffOptions,
): Promise<SemanticDiffResult> {
  const root = path.resolve(projectRoot);
  assertValidGitRef(options.baseRef);
  const baseRef = options.baseRef.trim();
  const useWorkingTreeHead = options.headRef === undefined;
  if (!useWorkingTreeHead) {
    assertValidGitRef(options.headRef!);
  }
  const headRefInput = (options.headRef ?? 'HEAD').trim();

  const baseCommit = await resolveGitCommit(root, baseRef, options.timeoutMs);
  const headCommit = await resolveGitCommit(
    root,
    useWorkingTreeHead ? 'HEAD' : headRefInput,
    options.timeoutMs,
  );

  const respectCursorIgnore = options.respectCursorIgnore !== false;

  const baseModel = await withGitArchiveDirectory(root, baseRef, (dir) =>
    scanProjectWithCursorIgnore(dir, respectCursorIgnore),
  );
  let headModel: ProjectScanResult;
  if (useWorkingTreeHead) {
    headModel = options.currentModel
      ? filterScanResultForCursorIgnore(
          options.currentModel,
          respectCursorIgnore ? loadProjectCursorIgnoreRules(root) : undefined,
        )
      : await scanProjectWithCursorIgnore(root, respectCursorIgnore);
  } else {
    headModel = await withGitArchiveDirectory(root, headRefInput, (dir) =>
      scanProjectWithCursorIgnore(dir, respectCursorIgnore),
    );
  }

  const baseEntities = indexById(baseModel.entities);
  const headEntities = indexById(headModel.entities);
  const entities = diffIds(baseEntities, headEntities, entityEquals);
  const deltas = new Map<string, EntitySemanticDelta>();

  const ensureDelta = (entityId: string): EntitySemanticDelta =>
    entitySemanticDelta(
      entityId,
      baseModel.attributes,
      headModel.attributes,
      baseModel.relations,
      headModel.relations,
    );

  for (const e of entities.added) {
    deltas.set(e.id, ensureDelta(e.id));
  }

  const modifiedByStructure = new Set(entities.modified.map((m) => m.id));
  const extraModified: Array<{ id: string; before: EntityFact; after: EntityFact; changes: string[] }> =
    [];
  for (const [id, after] of headEntities) {
    const before = baseEntities.get(id);
    if (!before) {
      continue;
    }
    const delta = ensureDelta(id);
    deltas.set(id, delta);
    const hasAttrRelDelta =
      delta.attributesAdded.length > 0 ||
      delta.attributesRemoved.length > 0 ||
      delta.attributesModified.length > 0 ||
      delta.relationsAdded.length > 0 ||
      delta.relationsRemoved.length > 0 ||
      delta.relationsModified.length > 0;
    if (hasAttrRelDelta && !modifiedByStructure.has(id)) {
      extraModified.push({ id, before, after, changes: ['attributesOrRelations'] });
    }
  }
  entities.modified.push(...extraModified);
  entities.modified.sort((a, b) => a.id.localeCompare(b.id));

  const views = diffIds(indexById(baseModel.views), indexById(headModel.views), viewEquals);

  const roles = diffIds(
    indexById(baseModel.roles),
    indexById(headModel.roles),
    (a, b) => roleEquals(a, b, baseModel, headModel),
  );

  const menuItems = diffIds(
    indexById(baseModel.menuItems),
    indexById(headModel.menuItems),
    menuItemEquals,
  );

  const toCs = (m: ProjectScanResult) =>
    m.liquibaseChangesets.map((c) => ({
      id: c.id,
      changesetId: c.changesetId,
      author: c.author,
      file: c.file,
    }));
  const baseCs = indexById(toCs(baseModel));
  const headCs = indexById(toCs(headModel));
  const liquibaseChangesets = diffIds(baseCs, headCs, (a, b) =>
    changesetEquals(a, b, baseModel, headModel),
  );

  const baseServices = new Map(serviceBeans(baseModel).map((s) => [s.id, s]));
  const headServices = new Map(serviceBeans(headModel).map((s) => [s.id, s]));
  const servicesAdded = [...headServices.values()].filter((s) => !baseServices.has(s.id));
  const servicesRemoved = [...baseServices.values()].filter((s) => !headServices.has(s.id));

  return {
    schemaVersion: SCHEMA_VERSION,
    baseRef,
    headRef: options.headRef ?? 'WORKING_TREE',
    baseCommit,
    headCommit,
    entities: { ...entities, deltas },
    views,
    roles,
    menuItems,
    liquibaseChangesets,
    services: { added: servicesAdded, removed: servicesRemoved },
    summary: {
      entities: {
        added: entities.added.length,
        removed: entities.removed.length,
        modified: entities.modified.length,
      },
      views: {
        added: views.added.length,
        removed: views.removed.length,
        modified: views.modified.length,
      },
      roles: {
        added: roles.added.length,
        removed: roles.removed.length,
        modified: roles.modified.length,
      },
      menuItems: {
        added: menuItems.added.length,
        removed: menuItems.removed.length,
        modified: menuItems.modified.length,
      },
      liquibaseChangesets: {
        added: liquibaseChangesets.added.length,
        removed: liquibaseChangesets.removed.length,
        modified: liquibaseChangesets.modified.length,
      },
      services: {
        added: servicesAdded.length,
        removed: servicesRemoved.length,
      },
    },
  };
}

export function renderSemanticDiffMarkdown(diff: SemanticDiffResult): string {
  const lines: string[] = [];
  lines.push('# Semantic project diff');
  lines.push('');
  lines.push(`schemaVersion: ${diff.schemaVersion}`);
  lines.push(`base: ${diff.baseRef}${diff.baseCommit ? ` (${diff.baseCommit})` : ''}`);
  lines.push(`head: ${diff.headRef}${diff.headCommit ? ` (${diff.headCommit})` : ''}`);
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push(
    `- entities: +${diff.summary.entities.added} / -${diff.summary.entities.removed} / ~${diff.summary.entities.modified}`,
  );
  lines.push(
    `- views: +${diff.summary.views.added} / -${diff.summary.views.removed} / ~${diff.summary.views.modified}`,
  );
  lines.push(
    `- roles: +${diff.summary.roles.added} / -${diff.summary.roles.removed} / ~${diff.summary.roles.modified}`,
  );
  lines.push(
    `- menuItems: +${diff.summary.menuItems.added} / -${diff.summary.menuItems.removed} / ~${diff.summary.menuItems.modified}`,
  );
  lines.push(
    `- liquibaseChangesets: +${diff.summary.liquibaseChangesets.added} / -${diff.summary.liquibaseChangesets.removed} / ~${diff.summary.liquibaseChangesets.modified}`,
  );
  lines.push(
    `- services: +${diff.summary.services.added} / -${diff.summary.services.removed}`,
  );
  lines.push('');

  const section = (title: string, body: string[]) => {
    lines.push(`## ${title}`);
    lines.push('');
    if (body.length === 0) {
      lines.push('_no changes_');
      lines.push('');
      return;
    }
    for (const row of body) {
      lines.push(row);
    }
    lines.push('');
  };

  section(
    'Entities added',
    diff.entities.added.map((e) => `- ${e.id} (${e.fqn})`),
  );
  section(
    'Entities removed',
    diff.entities.removed.map((e) => `- ${e.id} (${e.fqn})`),
  );
  section(
    'Entities modified',
    diff.entities.modified.map((m) => {
      const delta = diff.entities.deltas.get(m.id);
      const parts = [
        ...m.changes,
        delta?.attributesAdded.length ? `attrs+${delta.attributesAdded.length}` : '',
        delta?.attributesRemoved.length ? `attrs-${delta.attributesRemoved.length}` : '',
        delta?.relationsAdded.length ? `rels+${delta.relationsAdded.length}` : '',
        delta?.relationsRemoved.length ? `rels-${delta.relationsRemoved.length}` : '',
      ].filter(Boolean);
      return `- ${m.id}: ${parts.join(', ')}`;
    }),
  );

  section(
    'Views',
    [
      ...diff.views.added.map((v) => `- added ${v.id}`),
      ...diff.views.removed.map((v) => `- removed ${v.id}`),
      ...diff.views.modified.map((v) => `- modified ${v.id}: ${v.changes.join(', ')}`),
    ],
  );

  section(
    'Roles',
    [
      ...diff.roles.added.map((r) => `- added ${r.id}`),
      ...diff.roles.removed.map((r) => `- removed ${r.id}`),
      ...diff.roles.modified.map((r) => `- modified ${r.id}: ${r.changes.join(', ')}`),
    ],
  );

  if (
    diff.menuItems.added.length > 0 ||
    diff.menuItems.removed.length > 0 ||
    diff.menuItems.modified.length > 0
  ) {
    section(
      'Menu items',
      [
        ...diff.menuItems.added.map((m) => `- added ${m.id}`),
        ...diff.menuItems.removed.map((m) => `- removed ${m.id}`),
        ...diff.menuItems.modified.map((m) => `- modified ${m.id}: ${m.changes.join(', ')}`),
      ],
    );
  }

  section(
    'Liquibase changesets',
    [
      ...diff.liquibaseChangesets.added.map((c) => `- added ${c.id}`),
      ...diff.liquibaseChangesets.removed.map((c) => `- removed ${c.id}`),
      ...diff.liquibaseChangesets.modified.map((c) => `- modified ${c.id}: ${c.changes.join(', ')}`),
    ],
  );

  section(
    'Services',
    [
      ...diff.services.added.map((s) => `- added ${s.id}`),
      ...diff.services.removed.map((s) => `- removed ${s.id}`),
    ],
  );

  return lines.join('\n');
}