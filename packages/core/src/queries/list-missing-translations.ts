import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { maskSecretsInString } from '../context/secret-masking.js';
import type { MessageBundleFact, MessageEntryFact, ProjectScanResult } from '../model/index.js';

import { moduleNameForId } from './module-for-path.js';

export type MissingTranslationStatus = 'missing' | 'empty';

export interface MissingTranslationFallback {
  inDefaultBundle: boolean;
  inOtherLocales: string[];
}

export interface MissingTranslationLocaleRef {
  locale: string;
  file: string;
  line: number;
}

export interface MissingTranslationRow {
  id: string;
  key: string;
  bundle: string;
  group?: string;
  locale: string;
  status: MissingTranslationStatus;
  fallback: MissingTranslationFallback;
  presentIn: MissingTranslationLocaleRef[];
  module?: string;
}

export interface ListMissingTranslationsOptions {
  workspaceRoot: string;
  module?: string;
  bundle?: string;
  locales?: string[];
  includeEmpty?: boolean;
}

export interface ListMissingTranslationsResult {
  items: MissingTranslationRow[];
}

function isBlankValue(value: string): boolean {
  return value.trim().length === 0;
}

function parseKeyGroup(key: string): { group?: string } {
  const slash = key.indexOf('/');
  if (slash >= 0) {
    return { group: key.slice(0, slash) };
  }
  return {};
}

function namedLocale(locale: string): boolean {
  return locale.trim().length > 0;
}

function targetLocales(scan: ProjectScanResult, requested?: string[]): string[] {
  if (requested && requested.length > 0) {
    return [...new Set(requested.map((l) => l.trim()).filter(Boolean))].sort();
  }
  // `messages.properties` (`locale === ""`) is the DESIGN `default` fallback column,
  // not a target language. Diagnostics likewise check declared / named locales only.
  const declared = (scan.projectProperties?.locales.map((l) => l.value) ?? []).filter(namedLocale);
  const fromFiles = scan.messageBundles.map((b) => b.locale).filter(namedLocale);
  return [...new Set([...declared, ...fromFiles])].sort();
}

/** Groups locale-specific bundle files (e.g. messages_en / messages_ru) into one logical bundle. */
export function logicalBundleGroupKey(
  bundle: Pick<MessageBundleFact, 'moduleId' | 'logicalName' | 'packagePrefix'>,
): string {
  return `${bundle.moduleId}\0${bundle.logicalName}\0${bundle.packagePrefix ?? ''}`;
}

function logicalBundleGroupKeyForBundleId(
  scan: ProjectScanResult,
  bundleId: string,
): string {
  const bundle = scan.messageBundles.find((b) => b.id === bundleId);
  if (!bundle) {
    return bundleId;
  }
  return logicalBundleGroupKey(bundle);
}

function bundleLabelForGroup(scan: ProjectScanResult, groupKey: string): string {
  const bundle = scan.messageBundles.find((b) => logicalBundleGroupKey(b) === groupKey);
  return bundle?.logicalName ?? bundle?.file ?? groupKey.split('\0')[1] ?? groupKey;
}

function bundleMatchesFilter(
  scan: ProjectScanResult,
  bundleId: string,
  bundleFilter?: string,
): boolean {
  if (!bundleFilter) {
    return true;
  }
  const bundle = scan.messageBundles.find((b) => b.id === bundleId);
  if (!bundle) {
    return false;
  }
  const needle = bundleFilter.trim();
  return (
    bundle.logicalName.includes(needle) ||
    bundle.file.includes(needle) ||
    bundle.id.includes(needle) ||
    (bundle.packagePrefix?.includes(needle) ?? false)
  );
}

function moduleMatches(
  scan: ProjectScanResult,
  moduleId: string,
  moduleFilter?: string,
): boolean {
  if (!moduleFilter) {
    return true;
  }
  return moduleNameForId(moduleId, scan.modules) === moduleFilter;
}

function entryAllowed(file: string, workspaceRoot: string): boolean {
  const rules = loadCursorIgnoreRules(workspaceRoot);
  if (!rules) {
    return true;
  }
  return !isPathIgnored(file, rules);
}

function sortRows(a: MissingTranslationRow, b: MissingTranslationRow): number {
  const fileA = a.presentIn[0]?.file ?? '';
  const fileB = b.presentIn[0]?.file ?? '';
  return (
    fileA.localeCompare(fileB) ||
    a.key.localeCompare(b.key) ||
    a.locale.localeCompare(b.locale) ||
    a.id.localeCompare(b.id)
  );
}

export function listMissingTranslations(
  scan: ProjectScanResult,
  options: ListMissingTranslationsOptions,
): ListMissingTranslationsResult {
  const includeEmpty = options.includeEmpty !== false;
  const locales = targetLocales(scan, options.locales);

  const entries = scan.messageEntries.filter((e) => {
    if (!entryAllowed(e.file, options.workspaceRoot)) {
      return false;
    }
    if (!moduleMatches(scan, e.moduleId, options.module)) {
      return false;
    }
    if (!bundleMatchesFilter(scan, e.bundleId, options.bundle)) {
      return false;
    }
    return true;
  });

  const byLogicalBundleKey = new Map<string, MessageEntryFact[]>();
  for (const entry of entries) {
    const logicalBundle = logicalBundleGroupKeyForBundleId(scan, entry.bundleId);
    const mapKey = `${logicalBundle}\u001e${entry.key}`;
    const list = byLogicalBundleKey.get(mapKey) ?? [];
    list.push(entry);
    byLogicalBundleKey.set(mapKey, list);
  }

  const rows: MissingTranslationRow[] = [];

  for (const [mapKey, groupEntries] of byLogicalBundleKey) {
    const sep = mapKey.indexOf('\u001e');
    const logicalBundle = mapKey.slice(0, sep);
    const key = mapKey.slice(sep + 1);
    const { group } = parseKeyGroup(key);
    const bundle = bundleLabelForGroup(scan, logicalBundle);
    const moduleId = groupEntries[0]?.moduleId ?? '';
    const module = moduleNameForId(moduleId, scan.modules);

    const nonBlank = groupEntries.filter((e) => !isBlankValue(e.value));
    const presentIn: MissingTranslationLocaleRef[] = nonBlank
      .map((e) => ({
        locale: e.locale,
        file: maskSecretsInString(e.file),
        line: e.line,
      }))
      .sort((a, b) => a.locale.localeCompare(b.locale));

    const inDefault = nonBlank.some((e) => e.locale === '');
    const otherLocales = [
      ...new Set(nonBlank.filter((e) => e.locale !== '').map((e) => e.locale)),
    ].sort();

    for (const locale of locales) {
      const hit = groupEntries.find((e) => e.locale === locale);
      let status: MissingTranslationStatus | undefined;
      if (!hit) {
        status = 'missing';
      } else if (isBlankValue(hit.value)) {
        if (!includeEmpty) {
          continue;
        }
        status = 'empty';
      } else {
        continue;
      }

      const stableBundleId = logicalBundle.replace(/\0/g, ':');
      rows.push({
        id: `missing-tr:${stableBundleId}:${key}@${locale}`,
        key: maskSecretsInString(key),
        bundle: maskSecretsInString(bundle),
        group,
        locale,
        status,
        fallback: {
          inDefaultBundle: inDefault,
          inOtherLocales: otherLocales.filter((l) => l !== locale),
        },
        presentIn,
        module,
      });
    }
  }

  rows.sort(sortRows);
  return { items: rows };
}