import type { FocusGraph } from 'jmix-navigator/api';

type FocusGraphNodeKind = FocusGraph['nodes'][number]['kind'];

export function entityNameFromNodeId(nodeId: string): string | undefined {
  if (!nodeId.startsWith('entity:')) {
    return undefined;
  }
  const name = nodeId.slice('entity:'.length);
  return name.length > 0 ? name : undefined;
}

export function viewIdFromNodeId(nodeId: string): string | undefined {
  if (!nodeId.startsWith('view:')) {
    return undefined;
  }
  const id = nodeId.slice('view:'.length);
  return id.length > 0 ? id : undefined;
}

/** True only for focus-graph view nodes (`view:…`), not menu items. */
export function isViewNodeId(nodeId: string): boolean {
  return nodeId.startsWith('view:');
}

/** True only for entity nodes (`entity:…`), not enums. */
export function isEntityNodeId(nodeId: string): boolean {
  return nodeId.startsWith('entity:');
}

export function kindFromMetadata(metadata: Record<string, unknown> | undefined): FocusGraphNodeKind | string {
  const k = metadata?.kind;
  return typeof k === 'string' ? k : 'other';
}