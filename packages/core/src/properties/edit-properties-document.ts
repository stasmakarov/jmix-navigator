import {
  documentPrefersUnicodeEscapes,
  encodePropertyKey,
  encodePropertyValue,
  entryPrefersUnicodeEscapes,
  parsePropertiesDocument,
  siblingKeyPrefix,
  type PropertiesDocument,
  type PropertiesEntry,
  type PropertiesEol,
} from './properties-document.js';

export interface TextPatch {
  /** Offsets refer to the source this patch was computed against. */
  start: number;
  end: number;
  text: string;
}

export type PropertiesEditCode =
  | 'not-found'
  | 'duplicate-key'
  | 'invalid-entry'
  | 'key-exists'
  | 'empty-key'
  | 'read-only'
  | 'conflict';

export type PropertiesEditResult =
  | { ok: true; source: string; patches: TextPatch[]; changed: boolean }
  | { ok: false; code: PropertiesEditCode; message: string; currentValue?: string };

export interface CellEditDecisionInput {
  baseVersion: number;
  currentVersion: number;
  previousValue: string;
  /** Undefined when the key is absent from the current document. */
  currentValue: string | undefined;
  blocked: boolean;
}

/** Same-cell changes conflict; edits of other rows rebase when this cell is unchanged. */
export function decideCellEdit(
  input: CellEditDecisionInput,
): 'apply' | 'rebase' | 'conflict' | 'blocked' {
  if (input.blocked) {
    return 'blocked';
  }
  const current = input.currentValue ?? '';
  if (current !== input.previousValue) {
    return 'conflict';
  }
  if (input.currentVersion === input.baseVersion) {
    return 'apply';
  }
  return 'rebase';
}

export function applyTextPatches(source: string, patches: TextPatch[]): string {
  const ordered = [...patches].sort((a, b) => b.start - a.start || b.end - a.end);
  let out = source;
  for (const patch of ordered) {
    out = out.slice(0, patch.start) + patch.text + out.slice(patch.end);
  }
  return out;
}

function unchanged(source: string): PropertiesEditResult {
  return { ok: true, source, patches: [], changed: false };
}

function fail(code: PropertiesEditCode, message: string, currentValue?: string): PropertiesEditResult {
  return currentValue === undefined ? { ok: false, code, message } : { ok: false, code, message, currentValue };
}

function matchesFor(doc: PropertiesDocument, key: string): PropertiesEntry[] {
  return doc.entries.filter((entry) => entry.key === key);
}

function finish(source: string, patches: TextPatch[]): PropertiesEditResult {
  if (patches.length === 0) {
    return unchanged(source);
  }
  return { ok: true, source: applyTextPatches(source, patches), patches, changed: true };
}

/** New keys copy `=` / `:` style. Whitespace-only separators become `=` so the scanner still sees the key. */
function separatorForNewEntry(sibling: PropertiesEntry | undefined): string {
  const raw = sibling?.separatorRaw ?? '';
  if (raw.includes('=') || raw.includes(':')) {
    return raw;
  }
  return '=';
}

function separatorKeepingStyle(entry: PropertiesEntry): string {
  return entry.separatorRaw.length > 0 ? entry.separatorRaw : '=';
}

function valuePatch(doc: PropertiesDocument, entry: PropertiesEntry, value: string): TextPatch {
  const escapeUnicode = entryPrefersUnicodeEscapes(doc.source, entry);
  let encoded = encodePropertyValue(value, escapeUnicode);
  const sep = separatorKeepingStyle(entry);
  const hasExplicitSep = sep.includes('=') || sep.includes(':');
  // When the entry uses a whitespace-only separator, a leading '=' or ':' in the
  // value would be re-parsed as the separator unless escaped.
  if (!hasExplicitSep && encoded.length > 0 && (encoded[0] === '=' || encoded[0] === ':')) {
    encoded = `\\${encoded}`;
  }
  if (!entry.continued && entry.valueStart !== undefined && entry.valueEnd !== undefined) {
    let text = encoded;
    if (entry.separatorRaw === '' && encoded !== '') {
      text = `=${encoded}`;
    }
    return { start: entry.valueStart, end: entry.valueEnd, text };
  }
  const body = `${entry.leadingWs}${entry.rawKey}${sep}${encoded}`;
  return { start: entry.start, end: entry.contentEnd, text: body };
}

export function setPropertyValue(source: string, key: string, value: string): PropertiesEditResult {
  if (!key) {
    return fail('empty-key', 'Key is empty');
  }
  const doc = parsePropertiesDocument(source);
  const matches = matchesFor(doc, key);
  if (matches.length === 0) {
    return fail('not-found', `Key not found: ${key}`);
  }
  if (matches.length > 1) {
    return fail('duplicate-key', `Duplicate key blocks edit: ${key}`, matches[matches.length - 1]?.value);
  }
  const entry = matches[0]!;
  if (entry.invalid) {
    return fail('invalid-entry', entry.invalidReason ?? `Invalid entry: ${key}`, entry.value);
  }
  if (entry.value === value) {
    return unchanged(source);
  }
  return finish(source, [valuePatch(doc, entry, value)]);
}

export function deleteProperty(source: string, key: string): PropertiesEditResult {
  if (!key) {
    return fail('empty-key', 'Key is empty');
  }
  const doc = parsePropertiesDocument(source);
  const matches = matchesFor(doc, key);
  if (matches.length === 0) {
    return fail('not-found', `Key not found: ${key}`);
  }
  if (matches.length > 1) {
    return fail('duplicate-key', `Duplicate key blocks delete: ${key}`);
  }
  const entry = matches[0]!;
  return finish(source, [{ start: entry.start, end: entry.end, text: '' }]);
}

export function addProperty(source: string, key: string, value: string): PropertiesEditResult {
  if (!key) {
    return fail('empty-key', 'Key is empty');
  }
  const doc = parsePropertiesDocument(source);
  const matches = matchesFor(doc, key);
  if (matches.length > 0) {
    return fail('key-exists', `Key already exists: ${key}`, matches[matches.length - 1]?.value);
  }

  const escapeUnicode = documentPrefersUnicodeEscapes(doc.source);
  const prefix = siblingKeyPrefix(key);
  let sibling: PropertiesEntry | undefined;
  if (prefix) {
    for (const entry of doc.entries) {
      if (entry.key.startsWith(prefix)) {
        sibling = entry;
      }
    }
  }
  const insertAt = sibling ? sibling.end : source.length;
  const eol = sibling?.newline || doc.eol;
  const line = `${encodePropertyKey(key, escapeUnicode)}${separatorForNewEntry(sibling)}${encodePropertyValue(value, escapeUnicode)}`;
  let text = `${line}${eol}`;
  if (insertAt > 0 && !(insertAt === 1 && source.startsWith('\uFEFF'))) {
    const prev = source[insertAt - 1];
    if (prev !== '\n' && prev !== '\r') {
      text = `${eol}${text}`;
    }
  }
  return finish(source, [{ start: insertAt, end: insertAt, text }]);
}

export interface BundleFileSlot {
  id: string;
  label: string;
  source: string;
  writable: boolean;
}

export interface BundleFileEdit {
  id: string;
  source: string;
  patches: TextPatch[];
  changed: boolean;
}

export type BundleEditResult =
  | { ok: true; files: BundleFileEdit[] }
  | { ok: false; code: PropertiesEditCode; message: string };

function slotFailure(result: PropertiesEditResult, label: string): BundleEditResult | undefined {
  if (result.ok) {
    return undefined;
  }
  return { ok: false, code: result.code, message: `${label}: ${result.message}` };
}

/** Add a key to every writable file. Cancels entirely when the key already exists. */
export function addKeyToBundleFiles(
  files: BundleFileSlot[],
  key: string,
  values: Record<string, string | undefined>,
): BundleEditResult {
  if (!key) {
    return { ok: false, code: 'empty-key', message: 'Key is empty' };
  }
  for (const file of files) {
    const parsed = parsePropertiesDocument(file.source);
    const matches = matchesFor(parsed, key);
    if (matches.length > 1) {
      return { ok: false, code: 'duplicate-key', message: `${file.label}: duplicate key ${key}` };
    }
    if (matches.length === 1) {
      return { ok: false, code: 'key-exists', message: `${file.label}: key already exists: ${key}` };
    }
    const desired = values[file.id] ?? '';
    if (!file.writable && desired !== '') {
      return {
        ok: false,
        code: 'read-only',
        message: `${file.label}: read-only, cannot add a value`,
      };
    }
  }

  const edits: BundleFileEdit[] = [];
  for (const file of files) {
    if (!file.writable) {
      continue;
    }
    const desired = values[file.id] ?? '';
    const result = addProperty(file.source, key, desired);
    const failure = slotFailure(result, file.label);
    if (failure) {
      return failure;
    }
    if (!result.ok) {
      return { ok: false, code: 'invalid-entry', message: file.label };
    }
    edits.push({ id: file.id, source: result.source, patches: result.patches, changed: result.changed });
  }
  if (!edits.some((edit) => edit.changed)) {
    return { ok: false, code: 'read-only', message: 'No writable locale file for this bundle' };
  }
  return { ok: true, files: edits };
}

/** Delete a key from every locale file. One blocked file cancels the whole edit. */
export function deleteKeyFromBundleFiles(files: BundleFileSlot[], key: string): BundleEditResult {
  if (!key) {
    return { ok: false, code: 'empty-key', message: 'Key is empty' };
  }
  const edits: BundleFileEdit[] = [];
  let found = false;
  for (const file of files) {
    const parsed = parsePropertiesDocument(file.source);
    const matches = matchesFor(parsed, key);
    if (matches.length === 0) {
      continue;
    }
    found = true;
    if (!file.writable) {
      return { ok: false, code: 'read-only', message: `${file.label}: read-only, cannot delete ${key}` };
    }
    if (matches.length > 1) {
      return { ok: false, code: 'duplicate-key', message: `${file.label}: duplicate key ${key}` };
    }
    const result = deleteProperty(file.source, key);
    const failure = slotFailure(result, file.label);
    if (failure) {
      return failure;
    }
    if (!result.ok) {
      return { ok: false, code: 'invalid-entry', message: file.label };
    }
    edits.push({ id: file.id, source: result.source, patches: result.patches, changed: result.changed });
  }
  if (!found) {
    return { ok: false, code: 'not-found', message: `Key not found: ${key}` };
  }
  return { ok: true, files: edits };
}

export interface MessageCellEdit {
  source: string;
  key: string;
  previousValue: string;
  nextValue: string;
}

/** Apply one cell edit. Absent keys are added; empty next value on an absent key is a no-op. */
export function editMessageCell(input: MessageCellEdit): PropertiesEditResult {
  const doc = parsePropertiesDocument(input.source);
  const matches = matchesFor(doc, input.key);
  if (matches.length > 1 || matches.some((entry) => entry.invalid)) {
    const current = matches[matches.length - 1]?.value;
    const reason = matches.length > 1 ? 'Duplicate key' : matches[0]?.invalidReason ?? 'Invalid entry';
    return fail(matches.length > 1 ? 'duplicate-key' : 'invalid-entry', reason, current);
  }
  if (matches.length === 0) {
    if (input.previousValue !== '') {
      return fail('conflict', 'Key was removed', undefined);
    }
    if (input.nextValue === '') {
      return unchanged(input.source);
    }
    return addProperty(input.source, input.key, input.nextValue);
  }
  const current = matches[0]!.value;
  if (current !== input.previousValue) {
    return fail('conflict', 'Cell value changed', current);
  }
  return setPropertyValue(input.source, input.key, input.nextValue);
}

export function formatNewMessageProperties(key: string, value: string, eol: PropertiesEol = '\n'): string {
  return `${encodePropertyKey(key, false)}=${encodePropertyValue(value, false)}${eol}`;
}
