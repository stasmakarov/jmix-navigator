import type { TreeNodeKind } from './types.js';

/** Default codicon id (without `$(…)` wrapper) per tree node kind. */
export const DEFAULT_ICON_BY_KIND: Partial<Record<TreeNodeKind, string>> = {
  projectRoot: 'project',
  section: 'folder',
  property: 'info',
  message: 'info',
  entity: 'symbol-class',
  enum: 'symbol-enum',
  enumValue: 'symbol-enum-member',
  view: 'window',
  attribute: 'symbol-field',
  relation: 'references',
  viewRef: 'link',
  container: 'layers',
  route: 'link',
  sourceFile: 'file-code',
  diagnostic: 'warning',
  role: 'shield',
  rolePolicy: 'law',
  liquibaseChangelog: 'database',
  liquibaseChangeset: 'git-commit',
  liquibaseOperation: 'database',
  messageBundle: 'comment',
  messageKey: 'comment-discussion',
  menuItem: 'circle-outline',
  fragment: 'library',
  bean: 'symbol-class',
  dataRepository: 'repo',
  projectFile: 'file',
  addOn: 'extensions',
};

export function resolveTreeIconId(
  kind: TreeNodeKind,
  iconId?: string,
  opts?: { diagnosticSeverity?: 'error' },
): string | undefined {
  if (iconId) {
    return iconId;
  }
  if (kind === 'diagnostic' && opts?.diagnosticSeverity === 'error') {
    return 'error';
  }
  return DEFAULT_ICON_BY_KIND[kind];
}