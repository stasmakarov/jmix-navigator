export interface TreeLocation {
  /** Repo-relative POSIX path. */
  file: string;
  /** 1-based line number. */
  line: number;
}

export type TreeNodeKind =
  | 'section'
  | 'message'
  | 'entity'
  | 'enum'
  | 'view'
  | 'attribute'
  | 'relation'
  | 'viewRef'
  | 'container'
  | 'diagnostic'
  | 'enumValue'
  | 'route';

export interface TreeNodeBase {
  id: string;
  kind: TreeNodeKind;
  label: string;
  description?: string;
  tooltip?: string;
  location?: TreeLocation;
  /** VS Code `TreeItem.contextValue` for contributed menus. */
  contextValue?: string;
}

export interface EntityTreeNode extends TreeNodeBase {
  kind: 'entity';
  entityId: string;
  contextValue: 'jmixEntity';
}

export interface EnumTreeNode extends TreeNodeBase {
  kind: 'enum';
  enumId: string;
  contextValue: 'jmixEnum';
}

export interface ViewTreeNode extends TreeNodeBase {
  kind: 'view';
  viewId: string;
  contextValue: 'jmixView';
}

export type TreeNode =
  | TreeNodeBase
  | EntityTreeNode
  | EnumTreeNode
  | ViewTreeNode;

export interface TreeModel {
  roots: TreeNode[];
  /** Parent id → ordered children (sections use synthetic parent `root`). */
  childrenByParentId: Map<string, TreeNode[]>;
}