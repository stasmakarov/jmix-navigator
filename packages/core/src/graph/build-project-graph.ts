import { buildProjectIndexes, type ProjectIndexes } from '../indexes/project-indexes.js';
import {
  classifyEntityViewRelation,
  type EntityViewRelationKind,
} from '../linking/entity-view-relation.js';
import { attributeNodeId, entityNodeId } from '../model/ids.js';
import type { AttributeFact, EntityFact, EnumFact, ProjectScanResult } from '../model/index.js';
import { moduleNameForId } from '../queries/module-for-path.js';

import { graphProvenanceFromProvenance } from './provenance.js';
import type { GraphEdge, GraphEdgeKind, GraphNode, GraphNodeKind } from './types.js';

export interface ProjectGraph {
  nodes: Map<string, GraphNode>;
  outgoing: Map<string, GraphEdge[]>;
  incoming: Map<string, GraphEdge[]>;
  edges: GraphEdge[];
}

function viewEdgeKind(relationKind: EntityViewRelationKind): GraphEdgeKind {
  switch (relationKind) {
    case 'list':
    case 'lookup':
      return 'lists';
    case 'detail':
      return 'edits';
    case 'read':
      return 'reads';
    default:
      return 'uses';
  }
}

function addEdge(
  graph: {
    outgoing: Map<string, GraphEdge[]>;
    incoming: Map<string, GraphEdge[]>;
    edges: GraphEdge[];
  },
  edge: GraphEdge,
): void {
  graph.edges.push(edge);
  const out = graph.outgoing.get(edge.from) ?? [];
  out.push(edge);
  graph.outgoing.set(edge.from, out);
  const inc = graph.incoming.get(edge.to) ?? [];
  inc.push(edge);
  graph.incoming.set(edge.to, inc);
}

function ensureNode(
  nodes: Map<string, GraphNode>,
  scan: ProjectScanResult,
  nodeId: string,
  kind: GraphNodeKind,
  label: string,
  provenance: GraphNode['provenance'],
  moduleId?: string,
): void {
  if (nodes.has(nodeId)) {
    return;
  }
  nodes.set(nodeId, {
    id: nodeId,
    kind,
    label,
    module: moduleId ? moduleNameForId(moduleId, scan.modules) : undefined,
    provenance,
  });
}

function sortEdges(edges: GraphEdge[]): GraphEdge[] {
  return [...edges].sort((a, b) => a.id.localeCompare(b.id));
}

function finalizeAdjacency(graph: ProjectGraph): void {
  for (const [key, list] of graph.outgoing) {
    graph.outgoing.set(key, sortEdges(list));
  }
  for (const [key, list] of graph.incoming) {
    graph.incoming.set(key, sortEdges(list));
  }
  graph.edges = sortEdges(graph.edges);
}

export function buildProjectGraph(scan: ProjectScanResult): ProjectGraph {
  const indexes = buildProjectIndexes(scan);
  const nodes = new Map<string, GraphNode>();
  const outgoing = new Map<string, GraphEdge[]>();
  const incoming = new Map<string, GraphEdge[]>();
  const edges: GraphEdge[] = [];
  const bag = { outgoing, incoming, edges };

  for (const entity of scan.entities) {
    ensureNode(
      nodes,
      scan,
      entity.id,
      'entity',
      entity.fqn,
      graphProvenanceFromProvenance(entity.provenance, 'scanner/java-entity'),
      entity.moduleId,
    );
  }

  for (const view of scan.views) {
    if (!view.viewId || view.viewId.startsWith('descriptor:') || view.viewId.startsWith('controller:')) {
      continue;
    }
    ensureNode(
      nodes,
      scan,
      view.id,
      'view',
      view.viewId,
      graphProvenanceFromProvenance(view.provenance, 'scanner/java-view'),
      view.moduleId,
    );
  }

  for (const role of scan.roles) {
    ensureNode(
      nodes,
      scan,
      role.id,
      'role',
      role.code ?? role.fqn,
      graphProvenanceFromProvenance(role.provenance, 'scanner/java-role'),
      role.moduleId,
    );
  }

  for (const en of scan.enums) {
    ensureNode(
      nodes,
      scan,
      en.id,
      'enum',
      en.fqn,
      graphProvenanceFromProvenance(en.provenance, 'scanner/java-enum'),
      en.moduleId,
    );
  }

  for (const item of scan.menuItems) {
    if (item.menuItemKind !== 'item') {
      continue;
    }
    ensureNode(
      nodes,
      scan,
      item.id,
      'menu-item',
      item.itemId,
      graphProvenanceFromProvenance(item.provenance, 'scanner/xml-menu'),
      scan.menus.find((m) => m.id === item.menuConfigId)?.moduleId,
    );
  }

  addEntityStructuralEdges(scan, indexes, nodes, bag);
  addEntityEnumAttributeEdges(scan, indexes, nodes, bag);
  addViewEntityEdges(scan, indexes, nodes, bag);
  addRoleGrantEdges(scan, nodes, bag);
  addMenuOpenEdges(scan, nodes, bag);

  const graph: ProjectGraph = { nodes, outgoing, incoming, edges };
  finalizeAdjacency(graph);
  return graph;
}

function resolveEnumForAttribute(
  attr: AttributeFact,
  entity: EntityFact,
  enumByFqn: Map<string, EnumFact>,
): EnumFact | undefined {
  if (attr.enumTypeFqn) {
    const byAccessor = enumByFqn.get(attr.enumTypeFqn);
    if (byAccessor) {
      return byAccessor;
    }
  }
  const raw = attr.javaType.trim();
  if (!raw) {
    return undefined;
  }
  const candidates = new Set<string>();
  candidates.add(raw);
  if (raw.includes('.')) {
    candidates.add(raw);
  } else {
    candidates.add(`${entity.package}.${raw}`);
    const entityPkg = entity.fqn.slice(0, entity.fqn.lastIndexOf('.'));
    candidates.add(`${entityPkg}.${raw}`);
  }
  for (const c of candidates) {
    const hit = enumByFqn.get(c);
    if (hit) {
      return hit;
    }
  }
  for (const en of enumByFqn.values()) {
    if (en.fqn.endsWith(`.${raw}`)) {
      return en;
    }
  }
  return undefined;
}

function addEntityEnumAttributeEdges(
  scan: ProjectScanResult,
  indexes: ProjectIndexes,
  nodes: Map<string, GraphNode>,
  bag: {
    outgoing: Map<string, GraphEdge[]>;
    incoming: Map<string, GraphEdge[]>;
    edges: GraphEdge[];
  },
): void {
  const enumByFqn = new Map(scan.enums.map((e) => [e.fqn, e]));

  for (const attr of scan.attributes) {
    const entity = indexes.entityById.get(attr.entityId);
    if (!entity) {
      continue;
    }
    const en = resolveEnumForAttribute(attr, entity, enumByFqn);
    if (!en) {
      continue;
    }
    ensureNode(
      nodes,
      scan,
      en.id,
      'enum',
      en.fqn,
      graphProvenanceFromProvenance(en.provenance, 'scanner/java-enum'),
      en.moduleId,
    );
    const attrId = attributeNodeId(entity.fqn, attr.name);
    ensureNode(
      nodes,
      scan,
      attrId,
      'attribute',
      `${entity.fqn}.${attr.name}`,
      graphProvenanceFromProvenance(attr.provenance, 'scanner/java-entity-attribute'),
      entity.moduleId,
    );
    addEdge(bag, {
      id: `uses:${attrId}:${en.id}`,
      kind: 'uses',
      from: attrId,
      to: en.id,
      provenance: graphProvenanceFromProvenance(attr.provenance, 'scanner/java-enum-attribute', 'resolved'),
    });
    addEdge(bag, {
      id: `uses:${entity.id}:${attrId}`,
      kind: 'uses',
      from: entity.id,
      to: attrId,
      provenance: graphProvenanceFromProvenance(attr.provenance, 'scanner/java-entity-attribute', 'resolved'),
    });
  }
}

function addEntityStructuralEdges(
  scan: ProjectScanResult,
  indexes: ProjectIndexes,
  nodes: Map<string, GraphNode>,
  bag: {
    outgoing: Map<string, GraphEdge[]>;
    incoming: Map<string, GraphEdge[]>;
    edges: GraphEdge[];
  },
): void {
  for (const entity of scan.entities) {
    if (entity.superclassFqn) {
      const superEntity = indexes.entityByFqn.get(entity.superclassFqn);
      if (superEntity) {
        ensureNode(
          nodes,
          scan,
          superEntity.id,
          'entity',
          superEntity.fqn,
          graphProvenanceFromProvenance(superEntity.provenance, 'scanner/java-entity'),
          superEntity.moduleId,
        );
        addEdge(bag, {
          id: `extends:${entity.id}:${superEntity.id}`,
          kind: 'extends',
          from: entity.id,
          to: superEntity.id,
          provenance: graphProvenanceFromProvenance(entity.provenance, 'resolver/java-inheritance', 'resolved'),
        });
      }
    }
  }

  for (const rel of scan.relations) {
    const owner = indexes.entityById.get(rel.entityId);
    if (!owner) {
      continue;
    }
    const targetFqn = rel.targetEntityFqn;
    const resolution = targetFqn ? 'resolved' : 'unresolved';
    if (!targetFqn) {
      continue;
    }
    const target = indexes.entityByFqn.get(targetFqn);
    if (!target) {
      continue;
    }
    ensureNode(
      nodes,
      scan,
      target.id,
      'entity',
      target.fqn,
      graphProvenanceFromProvenance(target.provenance, 'scanner/java-entity'),
      target.moduleId,
    );
    addEdge(bag, {
      id: `relatesTo:${rel.id}`,
      kind: 'relatesTo',
      from: owner.id,
      to: target.id,
      provenance: graphProvenanceFromProvenance(rel.provenance, 'scanner/java-entity-relation', resolution),
    });
  }
}

function addViewEntityEdges(
  _scan: ProjectScanResult,
  indexes: ProjectIndexes,
  nodes: Map<string, GraphNode>,
  bag: {
    outgoing: Map<string, GraphEdge[]>;
    incoming: Map<string, GraphEdge[]>;
    edges: GraphEdge[];
  },
): void {
  for (const [entityId, views] of indexes.viewsByEntityId) {
    const entity = indexes.entityById.get(entityId);
    if (!entity) {
      continue;
    }
    for (const view of views) {
      if (!nodes.has(view.id)) {
        continue;
      }
      const { relationKind } = classifyEntityViewRelation(indexes, view, entityId);
      const primaryDc = (indexes.containersByViewId.get(view.viewId) ?? []).find(
        (dc) => dc.entityId === entityId,
      );
      const provSource = primaryDc?.provenance ?? view.provenance;
      addEdge(bag, {
        id: `view:${view.id}:entity:${entityId}:${relationKind}`,
        kind: viewEdgeKind(relationKind),
        from: view.id,
        to: entity.id,
        provenance: graphProvenanceFromProvenance(
          provSource,
          'linking/entity-view-relation',
          'resolved',
        ),
      });
    }
  }
}

function addRoleGrantEdges(
  scan: ProjectScanResult,
  nodes: Map<string, GraphNode>,
  bag: {
    outgoing: Map<string, GraphEdge[]>;
    incoming: Map<string, GraphEdge[]>;
    edges: GraphEdge[];
  },
): void {
  const viewIdToNode = new Map(
    scan.views.filter((v) => v.viewId && !v.viewId.startsWith('descriptor:')).map((v) => [v.viewId, v.id]),
  );

  for (const policy of scan.roleEntityPolicies) {
    if (policy.wildcardEntity || !policy.entityId) {
      continue;
    }
    if (!nodes.has(policy.roleId) || !nodes.has(policy.entityId)) {
      continue;
    }
    addEdge(bag, {
      id: `grants:${policy.id}`,
      kind: 'grants',
      from: policy.roleId,
      to: policy.entityId,
      provenance: graphProvenanceFromProvenance(policy.provenance, 'scanner/java-role-entity-policy', 'resolved'),
    });
  }

  for (const policy of scan.roleEntityAttributePolicies) {
    if (policy.wildcardEntity || !policy.entityId) {
      continue;
    }
    if (!nodes.has(policy.roleId) || !nodes.has(policy.entityId)) {
      continue;
    }
    addEdge(bag, {
      id: `grants:${policy.id}`,
      kind: 'grants',
      from: policy.roleId,
      to: policy.entityId,
      provenance: graphProvenanceFromProvenance(
        policy.provenance,
        'scanner/java-role-attribute-policy',
        'resolved',
      ),
    });
  }

  for (const policy of scan.roleViewPolicies) {
    if (!nodes.has(policy.roleId)) {
      continue;
    }
    for (const viewId of policy.resolvedViewIds) {
      const viewNode = viewIdToNode.get(viewId);
      if (!viewNode || !nodes.has(viewNode)) {
        continue;
      }
      addEdge(bag, {
        id: `grants:${policy.id}:${viewNode}`,
        kind: 'grants',
        from: policy.roleId,
        to: viewNode,
        provenance: graphProvenanceFromProvenance(policy.provenance, 'scanner/java-role-view-policy', 'resolved'),
      });
    }
  }
}

function addMenuOpenEdges(
  scan: ProjectScanResult,
  nodes: Map<string, GraphNode>,
  bag: {
    outgoing: Map<string, GraphEdge[]>;
    incoming: Map<string, GraphEdge[]>;
    edges: GraphEdge[];
  },
): void {
  const viewIdToNode = new Map(
    scan.views.filter((v) => v.viewId && !v.viewId.startsWith('descriptor:')).map((v) => [v.viewId, v.id]),
  );

  for (const item of scan.menuItems) {
    if (item.menuItemKind !== 'item' || !item.resolvedViewId) {
      continue;
    }
    const viewNode = viewIdToNode.get(item.resolvedViewId);
    if (!viewNode || !nodes.has(item.id) || !nodes.has(viewNode)) {
      continue;
    }
    addEdge(bag, {
      id: `opens:${item.id}:${viewNode}`,
      kind: 'opens',
      from: item.id,
      to: viewNode,
      provenance: graphProvenanceFromProvenance(item.provenance, 'scanner/xml-menu', 'resolved'),
    });
  }
}

/** Entity node id from FQN when present in scan (helper for tests). */
export function entityIdFromFqn(scan: ProjectScanResult, fqn: string): string | undefined {
  return scan.entities.find((e) => e.fqn === fqn)?.id ?? entityNodeId(fqn);
}