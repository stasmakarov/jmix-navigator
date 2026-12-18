import type { Provenance, ProjectScanResult } from '../model/index.js';
import { resolveEntityContextTarget } from '../context/resolve-entity-target.js';
import { resolveViewContextTarget } from '../context/resolve-view-target.js';

import type { GraphNodeKind } from './types.js';

export interface GraphNodeTargetMatch {
  nodeId: string;
  kind: GraphNodeKind;
  label: string;
  provenance: Provenance;
  resolution: 'ambiguous';
}

export type ResolveGraphNodeTargetResult =
  | { status: 'resolved'; nodeId: string; kind: GraphNodeKind; label: string }
  | { status: 'ambiguous'; matches: GraphNodeTargetMatch[] }
  | { status: 'not_found' };

function nodeKindFromId(nodeId: string): GraphNodeKind | undefined {
  if (nodeId.startsWith('entity:')) {
    return 'entity';
  }
  if (nodeId.startsWith('view:')) {
    return 'view';
  }
  if (nodeId.startsWith('role:')) {
    return 'role';
  }
  if (nodeId.startsWith('enum:')) {
    return 'enum';
  }
  if (nodeId.startsWith('menu-item:')) {
    return 'menu-item';
  }
  if (nodeId.startsWith('attribute:')) {
    return 'attribute';
  }
  return undefined;
}

function labelForNodeId(scan: ProjectScanResult, nodeId: string): string {
  const entity = scan.entities.find((e) => e.id === nodeId);
  if (entity) {
    return entity.fqn;
  }
  const view = scan.views.find((v) => v.id === nodeId);
  if (view) {
    return view.viewId;
  }
  const role = scan.roles.find((r) => r.id === nodeId);
  if (role) {
    return role.code ?? role.fqn;
  }
  const en = scan.enums.find((e) => e.id === nodeId);
  if (en) {
    return en.fqn;
  }
  const item = scan.menuItems.find((m) => m.id === nodeId);
  if (item) {
    return item.itemId;
  }
  const attr = scan.attributes.find((a) => a.id === nodeId);
  if (attr) {
    return `${attr.entityFqn}.${attr.name}`;
  }
  return nodeId;
}

function provenanceForNodeId(scan: ProjectScanResult, nodeId: string): Provenance {
  const entity = scan.entities.find((e) => e.id === nodeId);
  if (entity) {
    return entity.provenance;
  }
  const view = scan.views.find((v) => v.id === nodeId);
  if (view) {
    return view.provenance;
  }
  const role = scan.roles.find((r) => r.id === nodeId);
  if (role) {
    return role.provenance;
  }
  const en = scan.enums.find((e) => e.id === nodeId);
  if (en) {
    return en.provenance;
  }
  const item = scan.menuItems.find((m) => m.id === nodeId);
  if (item) {
    return item.provenance;
  }
  const attr = scan.attributes.find((a) => a.id === nodeId);
  if (attr) {
    return attr.provenance;
  }
  return { file: '', line: 1, confidence: 'heuristic' };
}

function resolveByDirectId(
  scan: ProjectScanResult,
  target: string,
): ResolveGraphNodeTargetResult | undefined {
  const collections: Array<{ kind: GraphNodeKind; id: string }> = [
    ...scan.entities.map((e) => ({ kind: 'entity' as const, id: e.id })),
    ...scan.views.map((v) => ({ kind: 'view' as const, id: v.id })),
    ...scan.roles.map((r) => ({ kind: 'role' as const, id: r.id })),
    ...scan.enums.map((e) => ({ kind: 'enum' as const, id: e.id })),
    ...scan.menuItems.map((m) => ({ kind: 'menu-item' as const, id: m.id })),
    ...scan.attributes.map((a) => ({ kind: 'attribute' as const, id: a.id })),
  ];
  const hit = collections.filter((c) => c.id === target);
  if (hit.length === 1) {
    const { kind, id } = hit[0]!;
    return { status: 'resolved', nodeId: id, kind, label: labelForNodeId(scan, id) };
  }
  if (hit.length > 1) {
    return {
      status: 'ambiguous',
      matches: hit.map((c) => ({
        nodeId: c.id,
        kind: c.kind,
        label: labelForNodeId(scan, c.id),
        provenance: provenanceForNodeId(scan, c.id),
        resolution: 'ambiguous',
      })),
    };
  }
  return undefined;
}

function resolveRoleSymbol(scan: ProjectScanResult, target: string): ProjectScanResult['roles'] {
  const byFqn = scan.roles.filter((r) => r.fqn === target);
  if (byFqn.length > 0) {
    return byFqn;
  }
  return scan.roles.filter((r) => r.code === target);
}

function resolveEnumSymbol(scan: ProjectScanResult, target: string): ProjectScanResult['enums'] {
  const byId = scan.enums.filter((e) => e.id === target);
  if (byId.length > 0) {
    return byId;
  }
  return scan.enums.filter((e) => e.fqn === target || e.fqn.endsWith(`.${target}`));
}

export function resolveGraphNodeTarget(
  scan: ProjectScanResult,
  target: string,
): ResolveGraphNodeTargetResult {
  const trimmed = target.trim();
  if (!trimmed) {
    return { status: 'not_found' };
  }

  const direct = resolveByDirectId(scan, trimmed);
  if (direct) {
    return direct;
  }

  const entityResolved = resolveEntityContextTarget(scan, trimmed);
  if (entityResolved.status === 'resolved') {
    return {
      status: 'resolved',
      nodeId: entityResolved.entityId,
      kind: 'entity',
      label: labelForNodeId(scan, entityResolved.entityId),
    };
  }
  if (entityResolved.status === 'ambiguous') {
    return {
      status: 'ambiguous',
      matches: entityResolved.matches.map((m) => ({
        nodeId: m.nodeId,
        kind: 'entity',
        label: m.fqn,
        provenance: m.provenance,
        resolution: 'ambiguous',
      })),
    };
  }

  const viewResolved = resolveViewContextTarget(scan, trimmed);
  if (viewResolved.status === 'resolved') {
    return {
      status: 'resolved',
      nodeId: viewResolved.viewNodeId,
      kind: 'view',
      label: labelForNodeId(scan, viewResolved.viewNodeId),
    };
  }
  if (viewResolved.status === 'ambiguous') {
    return {
      status: 'ambiguous',
      matches: viewResolved.matches.map((m) => ({
        nodeId: m.nodeId,
        kind: 'view',
        label: m.viewId,
        provenance: m.provenance,
        resolution: 'ambiguous',
      })),
    };
  }

  const roles = resolveRoleSymbol(scan, trimmed);
  if (roles.length === 1) {
    const role = roles[0]!;
    return {
      status: 'resolved',
      nodeId: role.id,
      kind: 'role',
      label: role.code ?? role.fqn,
    };
  }
  if (roles.length > 1) {
    return {
      status: 'ambiguous',
      matches: roles.map((role) => ({
        nodeId: role.id,
        kind: 'role',
        label: role.code ?? role.fqn,
        provenance: role.provenance,
        resolution: 'ambiguous',
      })),
    };
  }

  const enums = resolveEnumSymbol(scan, trimmed);
  if (enums.length === 1) {
    const en = enums[0]!;
    return { status: 'resolved', nodeId: en.id, kind: 'enum', label: en.fqn };
  }
  if (enums.length > 1) {
    return {
      status: 'ambiguous',
      matches: enums.map((en) => ({
        nodeId: en.id,
        kind: 'enum',
        label: en.fqn,
        provenance: en.provenance,
        resolution: 'ambiguous',
      })),
    };
  }

  const knownKind = nodeKindFromId(trimmed);
  if (knownKind) {
    return { status: 'not_found' };
  }

  return { status: 'not_found' };
}