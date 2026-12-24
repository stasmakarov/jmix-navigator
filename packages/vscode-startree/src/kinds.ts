import type { FocusGraph } from 'jmix-navigator/api';

type FocusGraphNodeKind = FocusGraph['nodes'][number]['kind'];

/** UI filter buckets shown as pills in the StarTree webview. */
export type FocusKindBucket =
  | 'entity'
  | 'view'
  | 'role'
  | 'module'
  | 'service'
  | 'changeset';

export const FOCUS_KIND_BUCKETS: FocusKindBucket[] = [
  'entity',
  'view',
  'role',
  'module',
  'service',
  'changeset',
];

export const DEFAULT_KIND_FILTER: Record<FocusKindBucket, boolean> = {
  entity: true,
  view: true,
  role: true,
  module: true,
  service: true,
  changeset: true,
};

export function focusKindToBucket(kind: FocusGraphNodeKind): FocusKindBucket | undefined {
  switch (kind) {
    case 'entity':
    case 'enum':
      return 'entity';
    case 'view':
    case 'menu-item':
      return 'view';
    case 'role':
      return 'role';
    case 'module':
    case 'module-group':
      return 'module';
    case 'bean':
      return 'service';
    case 'liquibase-changeset':
    case 'liquibase-changelog':
    case 'liquibase-operation':
    case 'liquibase-table':
      return 'changeset';
    default:
      return undefined;
  }
}

export function bucketLabel(bucket: FocusKindBucket): string {
  switch (bucket) {
    case 'entity':
      return 'Entity';
    case 'view':
      return 'View';
    case 'role':
      return 'Role';
    case 'module':
      return 'Module';
    case 'service':
      return 'Service';
    case 'changeset':
      return 'Changeset';
  }
}