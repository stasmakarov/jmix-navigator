const FRAMEWORK_KEY_PREFIXES = ['io.jmix.', 'com.vaadin.'];

const FLOWUI_BUILTIN_ROOT_PREFIXES = ['actions.', 'dialogs.', 'validation.'];

const FLOWUI_BUILTIN_ROOT_KEYS = [
  'dateFormat',
  'dateTimeFormat',
  'timeFormat',
  'trueString',
  'falseString',
];

export function isFrameworkMessageKey(resolvedKey: string): boolean {
  if (FRAMEWORK_KEY_PREFIXES.some((p) => resolvedKey.startsWith(p))) {
    return true;
  }
  if (FLOWUI_BUILTIN_ROOT_PREFIXES.some((p) => resolvedKey.startsWith(p))) {
    return true;
  }
  return FLOWUI_BUILTIN_ROOT_KEYS.some(
    (root) => resolvedKey === root || resolvedKey.startsWith(`${root}.`),
  );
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
  const rawGroup = context.messagesGroup ?? context.defaultPackage;
  const group = rawGroup.replace(/\//g, '.');
  return { key: `${group}/${trimmed}`, dynamic: false };
}

export function packageFromJavaResourcePath(repoRelPath: string): string {
  const match = repoRelPath.match(/src\/main\/resources\/(.+)\/[^/]+$/);
  if (!match) {
    return '';
  }
  return match[1].replace(/\//g, '.');
}