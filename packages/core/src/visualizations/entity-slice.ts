import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { resolveEntityContextTarget } from '../context/resolve-entity-target.js';
import { buildProjectIndexes } from '../indexes/project-indexes.js';
import { buildFeatureBindings } from '../linking/feature-linking.js';
import { beanNodeId } from '../model/ids.js';
import type { EntityFact, Provenance, ProjectScanResult } from '../model/index.js';
import { moduleNameForId } from '../queries/module-for-path.js';
import { buildProjectGraph } from '../graph/build-project-graph.js';

import { clampDepth, clampPositive, throwIfAborted, type GraphLimitOptions } from './limits.js';
import {
  assignErEntityMermaidIds,
  mermaidErAttributeType,
  mermaidEscapeLabel,
  sanitizeMermaidId,
} from './mermaid-id.js';
import { visualizationProvenance } from './provenance.js';
import { findReplaceEntityLinks } from './replace-entity.js';
import { beanSliceItem, collectSpiNeighbors } from './spi-neighbors.js';
import type {
  EntitySliceByModule,
  EntitySliceEdge,
  EntitySliceItem,
  EntitySliceModuleGroup,
  EntitySliceRole,
  GroupedEntityGraph,
  GroupedEntityGraphEdge,
  GroupedEntityGraphNode,
} from './types.js';

export interface BuildEntitySliceOptions {
  workspaceRoot?: string;
  respectCursorIgnore?: boolean;
  signal?: AbortSignal;
}

export interface BuildGroupedEntityGraphOptions extends GraphLimitOptions {
  interModuleOnly?: boolean;
  workspaceRoot?: string;
  respectCursorIgnore?: boolean;
}

export interface RenderEntityErMermaidOptions {
  entityIds?: string[];
  interModuleOnly?: boolean;
}

function groupKey(moduleId: string, role: EntitySliceRole): string {
  return `${moduleId}:${role}`;
}

function addToGroup(
  map: Map<string, EntitySliceModuleGroup>,
  _scan: ProjectScanResult,
  moduleId: string,
  role: EntitySliceRole,
  item: EntitySliceItem,
): void {
  const key = groupKey(moduleId, role);
  const moduleName = moduleNameForId(moduleId, _scan.modules) ?? moduleId;
  const existing = map.get(key);
  if (existing) {
    if (!existing.items.some((i) => i.id === item.id)) {
      existing.items.push(item);
    }
    return;
  }
  map.set(key, { moduleId, moduleName, role, items: [item] });
}

function normalizeGroups(map: Map<string, EntitySliceModuleGroup>): EntitySliceModuleGroup[] {
  const groups = [...map.values()];
  for (const g of groups) {
    g.items.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
  }
  groups.sort(
    (a, b) =>
      a.moduleName.localeCompare(b.moduleName) ||
      a.role.localeCompare(b.role) ||
      a.moduleId.localeCompare(b.moduleId),
  );
  return groups;
}

function itemFromView(view: { id: string; viewId: string; provenance: Provenance }): EntitySliceItem {
  return {
    id: view.id,
    label: view.viewId,
    kind: 'view',
    provenance: visualizationProvenance(view.provenance),
  };
}

function itemFromRole(role: { id: string; code?: string; fqn: string; provenance: Provenance }): EntitySliceItem {
  return {
    id: role.id,
    label: role.code ?? role.fqn,
    kind: 'role',
    provenance: visualizationProvenance(role.provenance),
  };
}

function itemFromMenu(item: {
  id: string;
  itemId: string;
  title?: string;
  provenance: Provenance;
}): EntitySliceItem {
  return {
    id: item.id,
    label: item.title ?? item.itemId,
    kind: 'menu-item',
    provenance: visualizationProvenance(item.provenance),
  };
}

function itemFromLiquibaseOp(op: { id: string; kind: string; tableName?: string; provenance: Provenance }, csLabel?: string): EntitySliceItem {
  const label = csLabel ? `${csLabel} (${op.kind}${op.tableName ? ` ${op.tableName}` : ''})` : `${op.kind}${op.tableName ? `:${op.tableName}` : ''}`;
  return {
    id: op.id,
    label,
    kind: 'liquibase-operation',
    provenance: visualizationProvenance(op.provenance),
  };
}

function liquibaseItemsForEntity(
  scan: ProjectScanResult,
  entity: EntityFact,
  bindings: ReturnType<typeof buildFeatureBindings>,
): EntitySliceItem[] {
  const items: EntitySliceItem[] = [];
  const seen = new Set<string>();
  const pushOp = (opId: string) => {
    if (seen.has(opId)) {
      return;
    }
    seen.add(opId);
    const op = scan.liquibaseOperations.find((o) => o.id === opId);
    if (!op) {
      return;
    }
    const cs = scan.liquibaseChangesets.find((c) => c.id === op.changesetFactId);
    const csLabel = cs ? `${cs.author}:${cs.changesetId}` : undefined;
    items.push(itemFromLiquibaseOp(op, csLabel));
  };
  for (const opId of bindings.liquibaseOpIdsByEntityId.get(entity.id) ?? []) {
    pushOp(opId);
  }
  if (entity.tableName) {
    for (const op of scan.liquibaseOperations) {
      if (op.tableName === entity.tableName && op.entityId !== entity.id) {
        pushOp(op.id);
      }
    }
  }
  return items;
}

export type BuildEntitySliceResult =
  | { status: 'ok'; slice: EntitySliceByModule }
  | { status: 'not_found' }
  | { status: 'ambiguous'; entityIds: string[] };

export function buildEntitySliceByModule(
  model: ProjectScanResult,
  entityName: string,
  options: BuildEntitySliceOptions = {},
): BuildEntitySliceResult {
  throwIfAborted(options.signal);
  const resolved = resolveEntityContextTarget(model, entityName);
  if (resolved.status === 'not_found') {
    return { status: 'not_found' };
  }
  if (resolved.status === 'ambiguous') {
    return { status: 'ambiguous', entityIds: resolved.matches.map((m) => m.nodeId) };
  }

  const entity = model.entities.find((e) => e.id === resolved.entityId);
  if (!entity) {
    return { status: 'not_found' };
  }

  const indexes = buildProjectIndexes(model);
  const bindings = buildFeatureBindings(model, indexes);
  const groupMap = new Map<string, EntitySliceModuleGroup>();
  const edges: EntitySliceEdge[] = [];

  const respectIgnore = options.respectCursorIgnore ?? true;
  const root = options.workspaceRoot ?? model.workspaceRoot;

  const addItem = (moduleId: string, role: EntitySliceRole, item: EntitySliceItem) => {
    if (respectIgnore && item.provenance.file) {
      const rules = loadCursorIgnoreRules(root);
      if (rules && isPathIgnored(item.provenance.file, rules)) {
        return;
      }
    }
    addToGroup(groupMap, model, moduleId, role, item);
    edges.push({
      id: `slice:${entity.id}:${item.id}`,
      from: entity.id,
      to: item.id,
      relation: role,
      provenance: item.provenance,
    });
  };

  for (const link of findReplaceEntityLinks(model, entity, root)) {
    const moduleId = link.moduleId;
    const role: EntitySliceRole = 'replace';
    const item: EntitySliceItem = {
      id: link.id,
      label: link.label,
      kind: 'entity',
      provenance: visualizationProvenance({
        file: link.provenance.file,
        line: link.provenance.line,
        confidence: 'explicit',
      }),
    };
    addItem(moduleId, role, item);
    if (link.relation === 'replacedBy') {
      edges.push({
        id: `replace:${link.id}:${entity.id}`,
        from: link.id,
        to: entity.id,
        relation: 'replaces',
        provenance: item.provenance,
      });
    } else {
      edges.push({
        id: `replace:${entity.id}:${link.id}`,
        from: entity.id,
        to: link.id,
        relation: 'replaces',
        provenance: item.provenance,
      });
    }
  }

  for (const vid of [...(bindings.viewsByEntityId.get(entity.id) ?? [])].sort()) {
    const view = model.views.find((v) => v.id === vid);
    if (!view) {
      continue;
    }
    addItem(view.moduleId, 'views', itemFromView(view));
  }

  for (const itemId of [...(bindings.menuItemIdsByEntityId.get(entity.id) ?? [])].sort()) {
    const menuItem = model.menuItems.find((m) => m.id === itemId);
    if (!menuItem || menuItem.menuItemKind === 'separator') {
      continue;
    }
    const menuMod =
      model.menus.find((m) => m.id === menuItem.menuConfigId)?.moduleId ?? entity.moduleId;
    addItem(menuMod, 'menu', itemFromMenu(menuItem));
  }

  for (const roleId of [...(bindings.rolesByEntityId.get(entity.id) ?? [])].sort()) {
    const role = model.roles.find((r) => r.id === roleId);
    if (!role) {
      continue;
    }
    addItem(role.moduleId, 'roles', itemFromRole(role));
  }

  for (const bean of indexes.beansByEntityId.get(entity.id) ?? []) {
    addItem(bean.moduleId, 'beans', beanSliceItem(bean));
  }
  for (const repo of indexes.dataRepositoriesByEntityId.get(entity.id) ?? []) {
    const id = beanNodeId(repo.fqn);
    addItem(repo.moduleId, 'beans', {
      id,
      label: repo.fqn,
      kind: 'repository',
      provenance: visualizationProvenance(repo.provenance),
    });
  }

  for (const opItem of liquibaseItemsForEntity(model, entity, bindings)) {
    const op = model.liquibaseOperations.find((o) => o.id === opItem.id);
    const changelog = op
      ? model.liquibaseChangelogs.find(
          (ch) =>
            ch.id === model.liquibaseChangesets.find((c) => c.id === op.changesetFactId)?.changelogId,
        )
      : undefined;
    const moduleId = changelog?.moduleId ?? entity.moduleId;
    addItem(moduleId, 'table', opItem);
  }

  for (const spiItem of collectSpiNeighbors(model, entity, {
    respectCursorIgnore: respectIgnore,
    workspaceRoot: root,
  })) {
    const bean = model.beans.find((b) => b.id === spiItem.id);
    const moduleId = bean?.moduleId ?? entity.moduleId;
    addItem(moduleId, 'spi', spiItem);
  }

  edges.sort((a, b) => a.id.localeCompare(b.id));

  return {
    status: 'ok',
    slice: {
      entityId: entity.id,
      entityLabel: entity.fqn,
      groups: normalizeGroups(groupMap),
      edges,
    },
  };
}

function exportableEntityIds(
  model: ProjectScanResult,
  options: BuildGroupedEntityGraphOptions,
): string[] {
  const root = options.workspaceRoot ?? model.workspaceRoot;
  const respect = options.respectCursorIgnore ?? true;
  const rules = respect ? loadCursorIgnoreRules(root) : undefined;
  return model.entities
    .filter((e) => {
      if (!rules || !e.javaFile) {
        return true;
      }
      return !isPathIgnored(e.javaFile, rules);
    })
    .map((e) => e.id)
    .sort((a, b) => a.localeCompare(b));
}

function entityRelationEdges(model: ProjectScanResult): GroupedEntityGraphEdge[] {
  const graph = buildProjectGraph(model);
  const edges: GroupedEntityGraphEdge[] = [];
  for (const edge of graph.edges) {
    if (edge.kind !== 'extends' && edge.kind !== 'relatesTo') {
      continue;
    }
    const fromEnt = model.entities.find((e) => e.id === edge.from);
    const toEnt = model.entities.find((e) => e.id === edge.to);
    if (!fromEnt || !toEnt) {
      continue;
    }
    edges.push({
      id: edge.id,
      from: edge.from,
      to: edge.to,
      relation: edge.kind,
      crossModule: fromEnt.moduleId !== toEnt.moduleId,
      provenance: edge.provenance.source?.file
        ? visualizationProvenance({
            file: edge.provenance.source.file,
            line: edge.provenance.source.range.line,
            confidence: edge.provenance.confidence,
          })
        : {},
    });
  }
  edges.sort((a, b) => a.id.localeCompare(b.id));
  return edges;
}

export function buildGroupedEntityGraph(
  model: ProjectScanResult,
  options: BuildGroupedEntityGraphOptions = {},
): GroupedEntityGraph {
  const depth = clampDepth(options.maxDepth, 1, 3);
  const maxNodes = clampPositive(options.maxNodes, 120);
  const maxEdges = clampPositive(options.maxEdges, 250);
  const interModuleOnly = options.interModuleOnly ?? false;
  const exportable = new Set(exportableEntityIds(model, options));

  let allEdges = entityRelationEdges(model).filter(
    (e) => exportable.has(e.from) && exportable.has(e.to),
  );
  if (interModuleOnly) {
    allEdges = allEdges.filter((e) => e.crossModule);
  }

  const adjacency = new Map<string, Set<string>>();
  for (const e of allEdges) {
    const out = adjacency.get(e.from) ?? new Set<string>();
    out.add(e.to);
    adjacency.set(e.from, out);
    const inc = adjacency.get(e.to) ?? new Set<string>();
    inc.add(e.from);
    adjacency.set(e.to, inc);
  }

  const crossModuleParticipants = new Set<string>();
  for (const e of allEdges) {
    if (e.crossModule) {
      crossModuleParticipants.add(e.from);
      crossModuleParticipants.add(e.to);
    }
  }

  let seedEntityIds: string[];
  if (interModuleOnly) {
    seedEntityIds = [...crossModuleParticipants].filter((id) => exportable.has(id)).sort((a, b) =>
      a.localeCompare(b),
    );
  } else {
    seedEntityIds = [...exportable].sort((a, b) => a.localeCompare(b));
  }

  const included = new Set<string>();
  let truncated = false;

  throwIfAborted(options.signal);

  if (depth <= 1 && !interModuleOnly) {
    for (const id of seedEntityIds) {
      options.signal?.throwIfAborted();
      if (included.size >= maxNodes) {
        truncated = true;
        break;
      }
      included.add(id);
    }
  } else if (depth <= 1 && interModuleOnly) {
    for (const id of seedEntityIds) {
      options.signal?.throwIfAborted();
      if (included.size >= maxNodes) {
        truncated = true;
        break;
      }
      included.add(id);
    }
  } else {
    for (const seed of seedEntityIds) {
      options.signal?.throwIfAborted();
      if (included.size >= maxNodes) {
        truncated = true;
        break;
      }
      const queue: Array<{ id: string; hop: number }> = [{ id: seed, hop: 0 }];
      const localVisited = new Set<string>([seed]);
      while (queue.length > 0) {
        options.signal?.throwIfAborted();
        const { id, hop } = queue.shift()!;
        if (included.size < maxNodes) {
          included.add(id);
        } else {
          truncated = true;
          break;
        }
        if (hop >= depth) {
          continue;
        }
        for (const nb of [...(adjacency.get(id) ?? [])].sort()) {
          if (localVisited.has(nb)) {
            continue;
          }
          localVisited.add(nb);
          queue.push({ id: nb, hop: hop + 1 });
        }
      }
    }
  }

  const nodeIds = [...included].sort((a, b) => a.localeCompare(b));
  const nodeIdSet = new Set(nodeIds);

  let edges = allEdges.filter((e) => nodeIdSet.has(e.from) && nodeIdSet.has(e.to));
  if (edges.length > maxEdges) {
    truncated = true;
    edges = edges.slice(0, maxEdges);
  }

  const moduleGroups = new Map<string, GroupedEntityGraphNode[]>();
  for (const id of nodeIds) {
    options.signal?.throwIfAborted();
    const ent = model.entities.find((e) => e.id === id);
    if (!ent) {
      continue;
    }
    const moduleId = ent.moduleId;
    const list = moduleGroups.get(moduleId) ?? [];
    list.push({
      id: ent.id,
      label: ent.fqn,
      moduleId,
      moduleName: moduleNameForId(moduleId, model.modules) ?? moduleId,
    });
    moduleGroups.set(moduleId, list);
  }

  const moduleGroupList = [...moduleGroups.entries()]
    .map(([moduleId, nodes]) => ({
      moduleId,
      moduleName: nodes[0]!.moduleName ?? moduleId,
      nodes: nodes.sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .sort((a, b) => a.moduleName.localeCompare(b.moduleName));

  return {
    moduleGroups: moduleGroupList,
    edges,
    truncated,
    stats: {
      nodeCount: nodeIds.length,
      edgeCount: edges.length,
      moduleCount: moduleGroupList.length,
      depth,
    },
  };
}

export function renderEntitySliceMermaid(slice: EntitySliceByModule): string {
  const lines: string[] = ['flowchart TB'];
  const centerId = sanitizeMermaidId(slice.entityId);
  lines.push(`  ${centerId}(["${mermaidEscapeLabel(slice.entityLabel)}"])`);

  for (const group of slice.groups) {
    const gid = sanitizeMermaidId(`${group.moduleId}_${group.role}`);
    const title = `${mermaidEscapeLabel(group.moduleName)} · ${group.role}`;
    lines.push(`  subgraph ${gid}["${title}"]`);
    for (const item of group.items) {
      const nid = sanitizeMermaidId(item.id);
      lines.push(`    ${nid}["${mermaidEscapeLabel(item.label)}"]`);
      lines.push(`    ${centerId} --> ${nid}`);
    }
    lines.push('  end');
  }

  for (const edge of slice.edges) {
    if (edge.relation !== 'replaces') {
      continue;
    }
    const from = sanitizeMermaidId(edge.from);
    const to = sanitizeMermaidId(edge.to);
    lines.push(`  ${from} ==>|replace| ${to}`);
  }

  return `${lines.join('\n')}\n`;
}

export function renderEntityErMermaid(
  model: ProjectScanResult,
  options: RenderEntityErMermaidOptions = {},
): string {
  const indexes = buildProjectIndexes(model);
  let entityIds = options.entityIds;
  if (!entityIds) {
    entityIds = model.entities.map((e) => e.id);
  }
  const idSet = new Set(entityIds);
  const lines: string[] = ['erDiagram'];

  const selectedEntities = [...idSet]
    .map((id) => indexes.entityById.get(id))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const erIds = assignErEntityMermaidIds(selectedEntities);

  for (const entity of selectedEntities.sort((a, b) => a.fqn.localeCompare(b.fqn))) {
    const entName = erIds.get(entity.id)!;
    const attrs = indexes.attributesByEntityId.get(entity.id) ?? [];
    lines.push(`  ${entName} {`);
    for (const attr of attrs.slice(0, 12)) {
      const type = mermaidErAttributeType(attr.javaType);
      const pk = attr.isId ? ' PK' : '';
      lines.push(`    ${type} ${attr.name}${pk}`);
    }
    lines.push('  }');
  }

  for (const rel of model.relations) {
    if (!idSet.has(rel.entityId) || !rel.targetEntityFqn) {
      continue;
    }
    const target = indexes.entityByFqn.get(rel.targetEntityFqn);
    if (!target || !idSet.has(target.id)) {
      continue;
    }
    if (options.interModuleOnly && indexes.entityById.get(rel.entityId)?.moduleId === target.moduleId) {
      continue;
    }
    const from = indexes.entityById.get(rel.entityId)!;
    const fromName = erIds.get(from.id)!;
    const toName = erIds.get(target.id)!;
    const card =
      rel.kind === 'MANY_TO_ONE'
        ? '}o--||'
        : rel.kind === 'ONE_TO_MANY'
          ? '||--o{'
          : rel.kind === 'MANY_TO_MANY'
            ? '}o--o{'
            : '||--||';
    lines.push(`  ${fromName} ${card} ${toName} : "${mermaidEscapeLabel(rel.kind)}"`);
  }

  return `${lines.join('\n')}\n`;
}