import type { EntityFact, MessageEntryFact, ViewFact } from '../model/index.js';

export interface MessageLookupOptions {
  locale?: string;
  packagePrefix?: string;
}

export function messagesByExactKey(
  entries: MessageEntryFact[],
  key: string,
  options?: MessageLookupOptions,
): MessageEntryFact[] {
  return entries.filter((e) => {
    if (e.key !== key) {
      return false;
    }
    if (options?.locale !== undefined && e.locale !== options.locale) {
      return false;
    }
    if (options?.packagePrefix && e.packagePrefix && e.packagePrefix !== options.packagePrefix) {
      return false;
    }
    return true;
  });
}

export function messagesByKeyPrefix(
  entries: MessageEntryFact[],
  prefix: string,
  options?: MessageLookupOptions,
): MessageEntryFact[] {
  const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
  return entries.filter((e) => {
    if (!e.key.startsWith(normalized) && e.key !== prefix.replace(/\/$/, '')) {
      return false;
    }
    if (options?.locale !== undefined && e.locale !== options.locale) {
      return false;
    }
    return true;
  });
}

export function entityMessageKeyPrefix(entity: EntityFact): string {
  const simple = entity.fqn.split('.').pop() ?? entity.entityName;
  const pkg = entity.package;
  return `${pkg}/${entity.entityName || simple}`;
}

export function entityMessageKeys(
  entries: MessageEntryFact[],
  entity: EntityFact,
  options?: MessageLookupOptions,
): MessageEntryFact[] {
  const prefix = entityMessageKeyPrefix(entity);
  return messagesByKeyPrefix(entries, prefix, options);
}

export function attributeMessageKeys(
  entries: MessageEntryFact[],
  entity: EntityFact,
  attributeName: string,
  options?: MessageLookupOptions,
): MessageEntryFact[] {
  const prefix = `${entityMessageKeyPrefix(entity)}.${attributeName}`;
  return messagesByKeyPrefix(entries, prefix, options);
}

export function viewMessageKeys(
  entries: MessageEntryFact[],
  view: ViewFact,
  options?: MessageLookupOptions,
): MessageEntryFact[] {
  const candidates: string[] = [];
  if (view.viewId) {
    const parts = view.viewId.split('.');
    const simple = parts[parts.length - 1];
    if (view.controllerFqn) {
      const pkg = view.controllerFqn.slice(0, view.controllerFqn.lastIndexOf('.'));
      candidates.push(`${pkg.replace(/\./g, '/')}/view/${simple}`);
      candidates.push(`${pkg}/${view.viewId}`);
    }
    candidates.push(view.viewId);
    candidates.push(`${view.viewId}.title`);
  }
  if (view.descriptorTitle?.startsWith('msg://')) {
    candidates.push(view.descriptorTitle.slice('msg://'.length));
  }
  const result: MessageEntryFact[] = [];
  const seen = new Set<string>();
  for (const key of candidates) {
    for (const hit of messagesByExactKey(entries, key, options)) {
      if (!seen.has(hit.id)) {
        seen.add(hit.id);
        result.push(hit);
      }
    }
    for (const hit of messagesByKeyPrefix(entries, key, options)) {
      if (!seen.has(hit.id)) {
        seen.add(hit.id);
        result.push(hit);
      }
    }
  }
  return result.sort((a, b) => a.key.localeCompare(b.key));
}