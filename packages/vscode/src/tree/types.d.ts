export interface TreeLocation {
    /** Repo-relative POSIX path. */
    file: string;
    /** 1-based line number. */
    line: number;
}
export type TreeNodeKind = 'projectRoot' | 'section' | 'property' | 'message' | 'entity' | 'enum' | 'view' | 'attribute' | 'relation' | 'viewRef' | 'container' | 'diagnostic' | 'enumValue' | 'route' | 'sourceFile' | 'role' | 'rolePolicy' | 'liquibaseChangelog' | 'liquibaseChangeset' | 'liquibaseOperation' | 'messageBundle' | 'messageKey' | 'menuItem' | 'fragment' | 'bean' | 'dataRepository' | 'projectFile' | 'addOn';
export interface TreeNodeBase {
    id: string;
    kind: TreeNodeKind;
    label: string;
    description?: string;
    tooltip?: string;
    location?: TreeLocation;
    /** VS Code codicon id (e.g. `database`); mapped to `ThemeIcon` in the provider. */
    iconId?: string;
    /** VS Code `TreeItem.contextValue` for contributed menus. */
    contextValue?: string;
    /** Message bundle node id (`message-bundle:…`). */
    bundleId?: string;
    /** Logical bundle id shared by `messages.properties` and `messages_<locale>.properties`. */
    logicalBundleId?: string;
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
export interface RoleTreeNode extends TreeNodeBase {
    kind: 'role';
    roleId: string;
}
export interface ProjectRootTreeNode extends TreeNodeBase {
    kind: 'projectRoot';
    contextValue: 'jmixProjectRoot';
}
export type TreeNode = TreeNodeBase | EntityTreeNode | EnumTreeNode | ViewTreeNode | RoleTreeNode | ProjectRootTreeNode;
export interface TreeModel {
    roots: TreeNode[];
    /** Parent id → ordered children (sections use synthetic parent `root`). */
    childrenByParentId: Map<string, TreeNode[]>;
}
//# sourceMappingURL=types.d.ts.map