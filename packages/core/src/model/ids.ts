/** Stable node id prefixes (deterministic, no random suffixes). */

export function moduleNodeId(name: string): string {
  return `module:${name}`;
}

export function entityNodeId(fqn: string): string {
  return `entity:${fqn}`;
}

export function attributeNodeId(entityFqn: string, attributeName: string): string {
  return `attribute:${entityFqn}.${attributeName}`;
}

export function enumNodeId(fqn: string): string {
  return `enum:${fqn}`;
}

export function viewNodeId(viewId: string): string {
  return `view:${viewId}`;
}

export function roleNodeId(fqn: string): string {
  return `role:${fqn}`;
}

export function rolePolicyNodeId(roleFqn: string, policyKind: string, index: number): string {
  return `role-policy:${roleFqn}:${policyKind}:${index}`;
}

export function changelogNodeId(file: string): string {
  return `liquibase-changelog:${file}`;
}

export function changesetNodeId(file: string, id: string, author: string): string {
  return `liquibase-changeset:${file}#${id}:${author}`;
}

export function liquibaseOpNodeId(changesetFactId: string, opIndex: number): string {
  return `liquibase-op:${changesetFactId}:${opIndex}`;
}

export function messageBundleNodeId(moduleId: string, logicalName: string, locale: string): string {
  return `message-bundle:${moduleId}:${logicalName}:${locale || 'default'}`;
}

export function messageEntryNodeId(bundleId: string, key: string): string {
  return `message-entry:${bundleId}:${key}`;
}

export function menuConfigNodeId(moduleId: string, file: string): string {
  return `menu-config:${moduleId}:${file}`;
}

export function menuItemNodeId(menuConfigId: string, itemId: string): string {
  return `menu-item:${menuConfigId}:${itemId}`;
}

/** Gradle project path `:app` → short module name `app`; `:` → `root`. */
export function dataRepositoryNodeId(fqn: string): string {
  return `data-repository:${fqn}`;
}

export function fragmentNodeId(fqn: string): string {
  return `fragment:${fqn}`;
}

export function beanNodeId(fqn: string): string {
  return `bean:${fqn}`;
}

export function endpointNodeId(fqn: string): string {
  return `endpoint:${fqn}`;
}

export function dataStoreNodeId(name: string): string {
  return `data-store:${name}`;
}

export function addOnNodeId(key: string): string {
  return `addon:${key}`;
}

export function projectFileNodeId(path: string): string {
  return `project-file:${path}`;
}

export function gradleProjectPathToModuleName(projectPath: string): string {
  const trimmed = projectPath.trim();
  if (trimmed === ':' || trimmed === '') {
    return 'root';
  }
  const withoutColon = trimmed.startsWith(':') ? trimmed.slice(1) : trimmed;
  return withoutColon.replace(/:/g, '-');
}