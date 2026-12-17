const FRAMEWORK_KEY_PREFIXES = ['io.jmix.', 'com.vaadin.'];

export function isFrameworkMessageKey(resolvedKey: string): boolean {
  return FRAMEWORK_KEY_PREFIXES.some((p) => resolvedKey.startsWith(p));
}

/**
 * Resolve a parsed msg key to a full dictionary key using Jmix group rules.
 * `rawKey` is the part after `msg://`.
 */
export function resolveMessageDictionaryKey(
  rawKey: string,
  context: {
    defaultPackage: string;
    messagesGroup?: string;
  },
): { key: string; dynamic: boolean } {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { key: '', dynamic: true };
  }
  if (trimmed.includes('${') || trimmed.includes('#{')) {
    return { key: trimmed, dynamic: true };
  }
  if (trimmed.startsWith('/')) {
    const key = trimmed.replace(/^\/+/, '');
    return { key, dynamic: key.length === 0 };
  }
  if (trimmed.includes('/')) {
    return { key: trimmed, dynamic: false };
  }
  const group = (context.messagesGroup ?? context.defaultPackage).replace(/\./g, '/');
  return { key: `${group}/${trimmed}`, dynamic: false };
}

export function packageFromJavaResourcePath(repoRelPath: string): string {
  const match = repoRelPath.match(/src\/main\/resources\/(.+)\/[^/]+$/);
  if (!match) {
    return '';
  }
  return match[1].replace(/\//g, '.');
}