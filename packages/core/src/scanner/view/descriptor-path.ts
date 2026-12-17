const RESOURCES_SUFFIX = 'src/main/resources/';

/**
 * Build ordered repo-relative POSIX paths for a `@ViewDescriptor` value.
 *
 * - Basename only → `{module}/src/main/resources/{packagePath}/{name}`
 * - Relative with subdirs (`sub/view.xml`) → `{module}/src/main/resources/{packagePath}/sub/view.xml`
 * - Classpath (`com/foo/view.xml` or `/com/foo/view.xml`) → `{module}/src/main/resources/com/foo/view.xml`
 */
export function resolveDescriptorCandidates(
  controllerPackage: string,
  moduleDirectory: string,
  descriptorPath: string,
): string[] {
  const trimmed = descriptorPath.trim();
  if (!trimmed) {
    return [];
  }

  const moduleDir = moduleDirectory.replace(/\\/g, '/').replace(/\/$/, '');
  const packagePath = controllerPackage.replace(/\./g, '/');
  const resourceRoot = `${moduleDir}/${RESOURCES_SUFFIX}`;

  const noLeading = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
  const candidates: string[] = [];

  const classpathStyle =
    trimmed.startsWith('/') || (noLeading.includes('/') && isClasspathStylePath(noLeading));

  if (classpathStyle) {
    candidates.push(`${resourceRoot}${noLeading}`);
  } else if (noLeading.includes('/')) {
    candidates.push(
      packagePath.length > 0
        ? `${resourceRoot}${packagePath}/${noLeading}`
        : `${resourceRoot}${noLeading}`,
    );
  } else if (packagePath.length > 0) {
    candidates.push(`${resourceRoot}${packagePath}/${noLeading}`);
  } else {
    candidates.push(`${resourceRoot}${noLeading}`);
  }

  return candidates;
}

const CLASSPATH_ROOT_SEGMENTS = new Set(['com', 'org', 'io', 'net', 'jakarta']);

function isClasspathStylePath(path: string): boolean {
  const first = path.split('/')[0]?.toLowerCase() ?? '';
  return CLASSPATH_ROOT_SEGMENTS.has(first);
}

/** Pick the first candidate that exists in the discovered resource index. */
export function pickExistingDescriptorPath(
  candidates: string[],
  discoveredViewXml: Set<string>,
  discoveredXmlResources: Set<string>,
): string | undefined {
  const index = new Set([...discoveredViewXml, ...discoveredXmlResources]);
  for (const c of candidates) {
    const normalized = c.replace(/\\/g, '/');
    if (index.has(normalized)) {
      return normalized;
    }
  }
  for (const c of candidates) {
    const normalized = c.replace(/\\/g, '/');
    const suffix = normalized.slice(normalized.indexOf(RESOURCES_SUFFIX) + RESOURCES_SUFFIX.length);
    for (const path of index) {
      if (path.endsWith(`/${suffix}`) || path === suffix) {
        return path;
      }
    }
  }
  return undefined;
}

export function packageFromJavaFile(javaFile: string): string {
  const normalized = javaFile.replace(/\\/g, '/');
  const marker = 'src/main/java/';
  const idx = normalized.indexOf(marker);
  if (idx < 0) {
    return '';
  }
  const after = normalized.slice(idx + marker.length);
  const slash = after.lastIndexOf('/');
  if (slash < 0) {
    return '';
  }
  return after.slice(0, slash).replace(/\//g, '.');
}