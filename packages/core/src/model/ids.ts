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

/** Gradle project path `:app` → short module name `app`; `:` → `root`. */
export function gradleProjectPathToModuleName(projectPath: string): string {
  const trimmed = projectPath.trim();
  if (trimmed === ':' || trimmed === '') {
    return 'root';
  }
  const withoutColon = trimmed.startsWith(':') ? trimmed.slice(1) : trimmed;
  return withoutColon.replace(/:/g, '-');
}