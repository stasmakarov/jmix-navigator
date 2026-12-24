import { buildProjectGraph } from '../graph/build-project-graph.js';
import { changesetNodeId, changelogNodeId, beanNodeId, moduleNodeId } from '../model/ids.js';
import type { ProvenanceConfidence } from '../model/provenance.js';
import type { ProjectScanResult } from '../model/index.js';
import { moduleNameForId } from '../queries/module-for-path.js';

import type { FocusGraphNodeKind } from './types.js';

export interface AdjacencyEdge {
  id: string;
  from: string;
  to: string;
  relation: string;
  directed: boolean;
  file?: string;
  line?: number;
  confidence?: ProvenanceConfidence;
}

export interface AdjacencyNode {
  id: string;
  label: string;
  kind: FocusGraphNodeKind;
  moduleId?: string;
  file?: string;
  line?: number;
  confidence?: ProvenanceConfidence;
  badge?: string;
  subtitle?: string;
}

export interface FocusAdjacency {
  nodes: Map<string, AdjacencyNode>;
  outgoing: Map<string, AdjacencyEdge[]>;
  incoming: Map<string, AdjacencyEdge[]>;
}

function addEdge(adj: FocusAdjacency, edge: AdjacencyEdge): void {
  const out = adj.outgoing.get(edge.from) ?? [];
  out.push(edge);
  adj.outgoing.set(edge.from, out);
  const inc = adj.incoming.get(edge.to) ?? [];
  inc.push(edge);
  adj.incoming.set(edge.to, inc);
}

function ensureNode(adj: FocusAdjacency, node: AdjacencyNode): void {
  if (!adj.nodes.has(node.id)) {
    adj.nodes.set(node.id, node);
  }
}

export function buildFocusAdjacency(scan: ProjectScanResult): FocusAdjacency {
  const adj: FocusAdjacency = {
    nodes: new Map(),
    outgoing: new Map(),
    incoming: new Map(),
  };

  for (const mod of scan.modules) {
    const id = moduleNodeId(mod.name);
    ensureNode(adj, {
      id,
      label: mod.name,
      kind: 'module',
      moduleId: mod.id,
      file: mod.buildFile,
      line: 1,
      confidence: 'explicit',
    });
  }

  for (const entity of scan.entities) {
    ensureNode(adj, {
      id: entity.id,
      label: entity.fqn,
      kind: 'entity',
      moduleId: entity.moduleId,
      file: entity.provenance.file,
      line: entity.provenance.line,
      confidence: entity.provenance.confidence,
      subtitle: entity.tableName,
    });
    const modNode = moduleNodeId(moduleNameForId(entity.moduleId, scan.modules) ?? entity.moduleId);
    addEdge(adj, {
      id: `module-owns:${modNode}:${entity.id}`,
      from: modNode,
      to: entity.id,
      relation: 'owns',
      directed: true,
      file: entity.provenance.file,
      line: entity.provenance.line,
      confidence: entity.provenance.confidence,
    });
  }

  for (const bean of scan.beans) {
    ensureNode(adj, {
      id: bean.id,
      label: bean.fqn,
      kind: 'bean',
      moduleId: bean.moduleId,
      file: bean.provenance.file,
      line: bean.provenance.line,
      confidence: bean.provenance.confidence,
      badge: bean.stereotype,
    });
    for (const eid of bean.referencedEntityIds) {
      addEdge(adj, {
        id: `bean-uses-entity:${bean.id}:${eid}`,
        from: bean.id,
        to: eid,
        relation: 'uses',
        directed: true,
        file: bean.provenance.file,
        line: bean.provenance.line,
        confidence: bean.entityRefConfidence ?? 'heuristic',
      });
    }
  }

  for (const cs of scan.liquibaseChangesets) {
    const changelog = scan.liquibaseChangelogs.find((c) => c.id === cs.changelogId);
    const id = cs.id;
    ensureNode(adj, {
      id,
      label: `${cs.author}:${cs.changesetId}`,
      kind: 'liquibase-changeset',
      moduleId: cs.moduleId ?? changelog?.moduleId,
      file: cs.provenance.file,
      line: cs.provenance.line,
      confidence: cs.provenance.confidence,
    });
    if (changelog) {
      addEdge(adj, {
        id: `changelog-contains:${changelog.id}:${id}`,
        from: changelog.id,
        to: id,
        relation: 'contains',
        directed: true,
        file: cs.provenance.file,
        line: cs.provenance.line,
        confidence: cs.provenance.confidence,
      });
    }
  }

  for (const ch of scan.liquibaseChangelogs) {
    ensureNode(adj, {
      id: ch.id,
      label: ch.file,
      kind: 'liquibase-changelog',
      moduleId: ch.moduleId,
      file: ch.provenance.file,
      line: ch.provenance.line,
      confidence: ch.provenance.confidence,
    });
  }

  for (const op of scan.liquibaseOperations) {
    ensureNode(adj, {
      id: op.id,
      label: op.kind + (op.tableName ? `:${op.tableName}` : ''),
      kind: 'liquibase-operation',
      moduleId: scan.liquibaseChangesets.find((c) => c.id === op.changesetFactId)?.changelogId
        ? scan.liquibaseChangelogs.find(
            (ch) =>
              ch.id ===
              scan.liquibaseChangesets.find((c) => c.id === op.changesetFactId)?.changelogId,
          )?.moduleId
        : undefined,
      file: op.provenance.file,
      line: op.provenance.line,
      confidence: op.provenance.confidence,
    });
    addEdge(adj, {
      id: `changeset-op:${op.changesetFactId}:${op.id}`,
      from: op.changesetFactId,
      to: op.id,
      relation: 'operation',
      directed: true,
      file: op.provenance.file,
      line: op.provenance.line,
      confidence: op.provenance.confidence,
    });
    if (op.tableName) {
      const tableId = `liquibase-table:${op.tableName}`;
      ensureNode(adj, {
        id: tableId,
        label: op.tableName,
        kind: 'liquibase-table',
        file: op.provenance.file,
        line: op.provenance.line,
        confidence: op.provenance.confidence,
      });
      addEdge(adj, {
        id: `op-table:${op.id}:${tableId}`,
        from: op.id,
        to: tableId,
        relation: 'table',
        directed: true,
        file: op.provenance.file,
        line: op.provenance.line,
        confidence: op.provenance.confidence,
      });
    }
    if (op.entityId) {
      addEdge(adj, {
        id: `op-entity:${op.id}:${op.entityId}`,
        from: op.id,
        to: op.entityId,
        relation: 'entity',
        directed: true,
        file: op.provenance.file,
        line: op.provenance.line,
        confidence: op.provenance.confidence,
      });
    }
  }

  const graph = buildProjectGraph(scan);
  for (const node of graph.nodes.values()) {
    const kind = node.kind as FocusGraphNodeKind;
    ensureNode(adj, {
      id: node.id,
      label: node.label,
      kind,
      moduleId: scan.entities.find((e) => e.id === node.id)?.moduleId ??
        scan.views.find((v) => v.id === node.id)?.moduleId ??
        scan.roles.find((r) => r.id === node.id)?.moduleId,
      file: node.provenance.source?.file,
      line: node.provenance.source?.range.line,
      confidence: node.provenance.confidence,
    });
  }
  for (const edge of graph.edges) {
    const directed = edge.kind === 'grants' || edge.kind === 'opens' || edge.kind === 'lists' ||
      edge.kind === 'reads' || edge.kind === 'edits' || edge.kind === 'uses';
    addEdge(adj, {
      id: edge.id,
      from: edge.from,
      to: edge.to,
      relation: edge.kind,
      directed,
      file: edge.provenance.source?.file,
      line: edge.provenance.source?.range.line,
      confidence: edge.provenance.confidence,
    });
  }

  for (const [, list] of adj.outgoing) {
    list.sort((a, b) => a.id.localeCompare(b.id));
  }
  for (const [, list] of adj.incoming) {
    list.sort((a, b) => a.id.localeCompare(b.id));
  }

  return adj;
}

export function resolveFocusCenter(
  scan: ProjectScanResult,
  centerId: string,
): AdjacencyNode | undefined {
  const adj = buildFocusAdjacency(scan);
  if (adj.nodes.has(centerId)) {
    return adj.nodes.get(centerId);
  }

  const trimmed = centerId.trim();
  const moduleHit = scan.modules.find((m) => m.id === trimmed || moduleNodeId(m.name) === trimmed);
  if (moduleHit) {
    return adj.nodes.get(moduleNodeId(moduleHit.name));
  }

  const beanHit = scan.beans.find((b) => b.id === trimmed || b.fqn === trimmed);
  if (beanHit) {
    return adj.nodes.get(beanHit.id);
  }

  const csHit = scan.liquibaseChangesets.find((c) => c.id === trimmed);
  if (csHit) {
    return adj.nodes.get(csHit.id);
  }

  if (trimmed.startsWith('liquibase-table:')) {
    return adj.nodes.get(trimmed);
  }

  return undefined;
}

export function wildcardRoleHidden(scan: ProjectScanResult, roleId: string): boolean {
  const role = scan.roles.find((r) => r.id === roleId);
  if (!role) {
    return false;
  }
  for (const p of scan.roleEntityPolicies) {
    if (p.roleId === roleId && p.wildcardEntity) {
      return true;
    }
  }
  for (const p of scan.roleEntityAttributePolicies) {
    if (p.roleId === roleId && p.wildcardEntity) {
      return true;
    }
  }
  for (const p of scan.roleViewPolicies) {
    if (p.roleId === roleId && p.wildcardViews) {
      return true;
    }
  }
  for (const p of scan.roleMenuPolicies) {
    if (p.roleId === roleId && p.wildcardMenus) {
      return true;
    }
  }
  return false;
}

export function tableIdForName(tableName: string): string {
  return `liquibase-table:${tableName}`;
}

export function syntheticChangesetId(file: string, id: string, author: string): string {
  return changesetNodeId(file, id, author);
}

export function syntheticChangelogId(file: string): string {
  return changelogNodeId(file);
}

export function syntheticBeanId(fqn: string): string {
  return beanNodeId(fqn);
}