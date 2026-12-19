import { isPathIgnored, type CursorIgnoreRules } from '../context/cursorignore.js';
import type { MessageBundleFact, MessageEntryFact } from '../model/facts.js';
import { logicalBundleGroupKey } from '../queries/list-missing-translations.js';
import {
  parsePropertiesDocument,
  type PropertiesDocument,
  type PropertiesEntry,
} from './properties-document.js';

export interface LogicalMessageBundleFile {
  locale: string;
  file: string;
  bundleId: string;
}

export interface LogicalMessageBundle {
  id: string;
  moduleId: string;
  moduleName: string;
  logicalName: string;
  packagePrefix?: string;
  label: string;
  files: LogicalMessageBundleFile[];
}

/** Stable id for the same grouping as {@link logicalBundleGroupKey}. */
export function logicalMessageBundleId(
  bundle: Pick<MessageBundleFact, 'moduleId' | 'logicalName' | 'packagePrefix'>,
): string {
  return logicalBundleGroupKey(bundle)
    .split('\0')
    .map((part) => encodeURIComponent(part))
    .join('~');
}

export function listLogicalMessageBundles(
  bundles: MessageBundleFact[],
  modules: { id: string; name: string }[],
): LogicalMessageBundle[] {
  const groups = new Map<string, MessageBundleFact[]>();
  for (const bundle of bundles) {
    const id = logicalMessageBundleId(bundle);
    const list = groups.get(id) ?? [];
    list.push(bundle);
    groups.set(id, list);
  }

  const out: LogicalMessageBundle[] = [];
  for (const [id, group] of groups) {
    const first = group[0]!;
    const files = [...group]
      .sort((a, b) => compareLocale(a.locale, b.locale) || a.file.localeCompare(b.file))
      .map((bundle) => ({
        locale: bundle.locale,
        file: bundle.file,
        bundleId: bundle.id,
      }));
    const label = first.packagePrefix
      ? `${first.packagePrefix}/${first.logicalName}`
      : first.logicalName;
    out.push({
      id,
      moduleId: first.moduleId,
      moduleName: modules.find((mod) => mod.id === first.moduleId)?.name ?? first.moduleId,
      logicalName: first.logicalName,
      packagePrefix: first.packagePrefix,
      label,
      files,
    });
  }
  out.sort((a, b) => a.label.localeCompare(b.label) || a.moduleName.localeCompare(b.moduleName) || a.id.localeCompare(b.id));
  return out;
}

function compareLocale(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a === '') {
    return -1;
  }
  if (b === '') {
    return 1;
  }
  return a.localeCompare(b);
}

export interface CrossBundleKeyConflict {
  key: string;
  otherBundle: string;
}

/** Same logical key in another bundle of the same module. Locales of one bundle are not conflicts. */
export function findCrossBundleKeyConflicts(
  bundles: MessageBundleFact[],
  entries: MessageEntryFact[],
  logicalBundleId: string,
): CrossBundleKeyConflict[] {
  const mine = bundles.filter((bundle) => logicalMessageBundleId(bundle) === logicalBundleId);
  const moduleId = mine[0]?.moduleId;
  if (!moduleId) {
    return [];
  }
  const myBundleIds = new Set(mine.map((bundle) => bundle.id));
  const myKeys = new Set(
    entries.filter((entry) => myBundleIds.has(entry.bundleId)).map((entry) => entry.key),
  );
  const conflicts: CrossBundleKeyConflict[] = [];
  const seen = new Set<string>();
  for (const bundle of bundles) {
    if (bundle.moduleId !== moduleId || myBundleIds.has(bundle.id)) {
      continue;
    }
    const otherLabel = bundle.packagePrefix
      ? `${bundle.packagePrefix}/${bundle.logicalName}`
      : bundle.file.split('/').pop() ?? bundle.logicalName;
    for (const entry of entries) {
      if (entry.bundleId !== bundle.id || !myKeys.has(entry.key)) {
        continue;
      }
      const dedup = `${entry.key}\0${otherLabel}`;
      if (seen.has(dedup)) {
        continue;
      }
      seen.add(dedup);
      conflicts.push({ key: entry.key, otherBundle: otherLabel });
    }
  }
  conflicts.sort((a, b) => a.key.localeCompare(b.key) || a.otherBundle.localeCompare(b.otherBundle));
  return conflicts;
}

export function messagesFileEditability(
  repoRelativePath: string,
  rules: CursorIgnoreRules | undefined,
): { readOnly: boolean; reason?: string } {
  if (rules && isPathIgnored(repoRelativePath, rules)) {
    return {
      readOnly: true,
      reason: 'Matched by .cursorignore. This column is read-only in the messages table.',
    };
  }
  return { readOnly: false };
}

const MESSAGES_FILE_RE = /^messages(?:_[A-Za-z0-9_-]+)?\.properties$/;
const LOCALE_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** Path of `messages.properties` / `messages_<locale>.properties` next to an existing bundle file. */
export function messageBundleFilePath(siblingFile: string, locale: string): string | undefined {
  const norm = siblingFile.replace(/\\/g, '/');
  const slash = norm.lastIndexOf('/');
  const dir = slash >= 0 ? norm.slice(0, slash + 1) : '';
  const base = slash >= 0 ? norm.slice(slash + 1) : norm;
  if (!MESSAGES_FILE_RE.test(base)) {
    return undefined;
  }
  if (locale !== '' && !LOCALE_RE.test(locale)) {
    return undefined;
  }
  const name = locale === '' ? 'messages.properties' : `messages_${locale}.properties`;
  return `${dir}${name}`;
}

export type MessagesCellStatus =
  | 'value'
  | 'empty'
  | 'whitespace'
  | 'missing'
  | 'blocked'
  | 'file-missing';

export interface MessagesTableCell {
  status: MessagesCellStatus;
  value: string;
  line?: number;
  blockedReason?: string;
  fallback?: { label: string; value: string };
}

export interface MessagesTableColumn {
  id: string;
  locale: string;
  label: string;
  /** Repo-relative path. Host-only; strip before rendering the webview. */
  file: string;
  fileName: string;
  fileMissing: boolean;
  undeclared: boolean;
  readOnly: boolean;
  readOnlyReason?: string;
}

export interface MessagesTableRow {
  key: string;
  group?: string;
  /** Absent, empty, or whitespace in at least one existing locale file. */
  missing: boolean;
  cells: Record<string, MessagesTableCell>;
}

export interface MessagesTableSourceFile {
  locale: string;
  file: string;
  source?: string;
  readOnly?: boolean;
  readOnlyReason?: string;
}

export interface MessagesTableModel {
  id: string;
  title: string;
  columns: MessagesTableColumn[];
  rows: MessagesTableRow[];
}

export interface BuildMessagesTableInput {
  id: string;
  title: string;
  /** Locales from `jmix.core.available-locales`. Empty when that property is not configured. */
  declaredLocales: string[];
  files: MessagesTableSourceFile[];
}

export function columnIdForLocale(locale: string): string {
  return locale === '' ? 'default' : `l:${locale}`;
}

function fileNameOf(file: string): string {
  const norm = file.replace(/\\/g, '/');
  const slash = norm.lastIndexOf('/');
  return slash >= 0 ? norm.slice(slash + 1) : norm;
}

function columnLabel(
  locale: string,
  flags: { fileMissing: boolean; undeclared: boolean; readOnly: boolean },
): string {
  const base = locale === '' ? 'default' : locale;
  const notes: string[] = [];
  if (flags.fileMissing) {
    notes.push('file missing');
  }
  if (flags.undeclared) {
    notes.push('not in available-locales');
  }
  if (flags.readOnly) {
    notes.push('read-only');
  }
  return notes.length > 0 ? `${base} (${notes.join(', ')})` : base;
}

export function buildMessagesTable(input: BuildMessagesTableInput): MessagesTableModel {
  const byLocale = new Map<string, MessagesTableSourceFile>();
  for (const file of input.files) {
    if (!byLocale.has(file.locale)) {
      byLocale.set(file.locale, file);
    }
  }

  const declaredList = input.declaredLocales.filter((locale) => locale && locale !== '');
  const declared = new Set(declaredList);
  const hasDeclaration = declared.size > 0;

  const locales: string[] = [];
  if (byLocale.has('')) {
    locales.push('');
  }
  for (const locale of declaredList) {
    if (byLocale.has(locale) && !locales.includes(locale)) {
      locales.push(locale);
    }
  }
  const extras = [...byLocale.keys()]
    .filter((locale) => locale !== '' && !declared.has(locale))
    .sort((a, b) => a.localeCompare(b));
  for (const locale of extras) {
    if (!locales.includes(locale)) {
      locales.push(locale);
    }
  }

  const columns: MessagesTableColumn[] = [];
  const docs = new Map<string, PropertiesDocument>();
  for (const locale of locales) {
    const file = byLocale.get(locale);
    if (!file) {
      continue;
    }
    const fileMissing = file.source === undefined;
    const undeclared = hasDeclaration && locale !== '' && !declared.has(locale);
    const column: MessagesTableColumn = {
      id: columnIdForLocale(locale),
      locale,
      label: columnLabel(locale, {
        fileMissing,
        undeclared,
        readOnly: file.readOnly === true,
      }),
      file: file.file,
      fileName: fileNameOf(file.file),
      fileMissing,
      undeclared,
      readOnly: file.readOnly === true,
      readOnlyReason: file.readOnlyReason,
    };
    columns.push(column);
    if (file.source !== undefined) {
      docs.set(column.id, parsePropertiesDocument(file.source));
    }
  }

  const keyOrder: string[] = [];
  const seen = new Set<string>();
  for (const column of columns) {
    const doc = docs.get(column.id);
    if (!doc) {
      continue;
    }
    for (const entry of doc.entries) {
      if (!entry.key || seen.has(entry.key)) {
        continue;
      }
      seen.add(entry.key);
      keyOrder.push(entry.key);
    }
  }

  const entriesByColumn = new Map<string, Map<string, PropertiesEntry[]>>();
  for (const [colId, doc] of docs) {
    const byKey = new Map<string, PropertiesEntry[]>();
    for (const entry of doc.entries) {
      if (!entry.key) {
        continue;
      }
      const list = byKey.get(entry.key);
      if (list) {
        list.push(entry);
      } else {
        byKey.set(entry.key, [entry]);
      }
    }
    entriesByColumn.set(colId, byKey);
  }

  const rows: MessagesTableRow[] = keyOrder.map((key) => {
    const cells: Record<string, MessagesTableCell> = {};
    for (const column of columns) {
      cells[column.id] = cellFor(entriesByColumn.get(column.id), key, column.fileMissing);
    }
    const slash = key.indexOf('/');
    const group = slash > 0 ? key.slice(0, slash) : undefined;
    const missing = columns.some((column) => {
      if (column.fileMissing) {
        return false;
      }
      const status = cells[column.id]?.status;
      return status === 'missing' || status === 'empty' || status === 'whitespace';
    });
    return { key, group, missing, cells };
  });

  for (const row of rows) {
    const fallbackColumn = columns.find((column) => row.cells[column.id]?.status === 'value');
    const fallbackCell = fallbackColumn ? row.cells[fallbackColumn.id] : undefined;
    if (!fallbackColumn || !fallbackCell || fallbackCell.status !== 'value') {
      continue;
    }
    for (const column of columns) {
      if (column.id === fallbackColumn.id) {
        continue;
      }
      const cell = row.cells[column.id];
      if (!cell) {
        continue;
      }
      if (cell.status === 'missing' || cell.status === 'empty' || cell.status === 'whitespace') {
        cell.fallback = { label: fallbackColumn.label, value: fallbackCell.value };
      }
    }
  }

  return { id: input.id, title: input.title, columns, rows };
}

function cellFor(
  byKey: Map<string, PropertiesEntry[]> | undefined,
  key: string,
  fileMissing: boolean,
): MessagesTableCell {
  if (fileMissing || !byKey) {
    return { status: 'file-missing', value: '' };
  }
  const matches = byKey.get(key) ?? [];
  if (matches.length === 0) {
    return { status: 'missing', value: '' };
  }
  const first = matches[0]!;
  const last = matches[matches.length - 1]!;
  if (matches.length > 1) {
    return {
      status: 'blocked',
      value: last.value,
      line: first.line,
      blockedReason: `Duplicate key (${matches.length} entries). Resolve it in the file before editing here.`,
    };
  }
  return cellFromEntry(last);
}

function cellFromEntry(entry: PropertiesEntry): MessagesTableCell {
  if (entry.invalid) {
    return {
      status: 'blocked',
      value: entry.value,
      line: entry.line,
      blockedReason: entry.invalidReason ?? 'Invalid properties escape',
    };
  }
  if (entry.value === '') {
    return { status: 'empty', value: '', line: entry.line };
  }
  if (entry.value.trim() === '') {
    return { status: 'whitespace', value: entry.value, line: entry.line };
  }
  return { status: 'value', value: entry.value, line: entry.line };
}

export interface MessagesTableViewColumn {
  id: string;
  label: string;
  fileName: string;
  fileMissing: boolean;
  undeclared: boolean;
  readOnly: boolean;
  readOnlyReason?: string;
  version: number;
  createOffered: boolean;
}

export interface MessagesTableViewCell {
  status: MessagesCellStatus;
  value: string;
  blockedReason?: string;
  fallback?: { label: string; value: string };
}

export interface MessagesTableViewRow {
  key: string;
  group?: string;
  missing: boolean;
  cells: Record<string, MessagesTableViewCell>;
}

export interface MessagesTableViewModel {
  title: string;
  columns: MessagesTableViewColumn[];
  rows: MessagesTableViewRow[];
  dirtyFiles: string[];
  conflicts: CrossBundleKeyConflict[];
  notice?: string;
}

/** Webview payload: basenames and cell text only, no repo or absolute paths. */
export function toMessagesTableView(
  model: MessagesTableModel,
  options?: {
    versions?: Record<string, number>;
    dirtyFiles?: string[];
    conflicts?: CrossBundleKeyConflict[];
    notice?: string;
  },
): MessagesTableViewModel {
  return {
    title: model.title,
    columns: model.columns.map((column) => ({
      id: column.id,
      label: column.label,
      fileName: column.fileName,
      fileMissing: column.fileMissing,
      undeclared: column.undeclared,
      readOnly: column.readOnly,
      readOnlyReason: column.readOnlyReason,
      version: options?.versions?.[column.id] ?? 0,
      createOffered: column.fileMissing && !column.readOnly,
    })),
    rows: model.rows.map((row) => ({
      key: row.key,
      group: row.group,
      missing: row.missing,
      cells: Object.fromEntries(
        Object.entries(row.cells).map(([id, cell]) => [
          id,
          {
            status: cell.status,
            value: cell.value,
            blockedReason: cell.blockedReason,
            fallback: cell.fallback,
          },
        ]),
      ),
    })),
    dirtyFiles: options?.dirtyFiles ?? [],
    conflicts: options?.conflicts ?? [],
    notice: options?.notice,
  };
}

/** Locales that came from application config (they carry provenance; file-only locales do not). */
export function declaredLocalesFromScan(
  locales: { value: string; provenance?: unknown }[] | undefined,
): string[] {
  if (!locales) {
    return [];
  }
  const declared: string[] = [];
  for (const locale of locales) {
    if (!locale.provenance || !locale.value || locale.value === '') {
      continue;
    }
    if (!declared.includes(locale.value)) {
      declared.push(locale.value);
    }
  }
  return declared;
}
