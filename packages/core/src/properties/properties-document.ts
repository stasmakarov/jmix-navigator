/**
 * Lossless Java `.properties` document (Jmix message bundles).
 *
 * Unchanged documents serialize back to the original string: comments, blank
 * lines, key order, separators, continuations, unicode escapes vs raw UTF-8,
 * trailing newline, and CRLF/LF are kept because the source text is the model.
 * Edits splice only the affected span.
 */

export type PropertiesEol = '\n' | '\r\n' | '\r';

export interface PropertiesEntry {
  /** Logical (unescaped) key. Empty when the line has no key. */
  key: string;
  /** Logical (unescaped) value. */
  value: string;
  /** 0-based offset of the first physical line. */
  start: number;
  /** Exclusive end, including the entry's trailing newline when present. */
  end: number;
  /** Exclusive end of the last physical line's content (before its newline). */
  contentEnd: number;
  /** 1-based line of the key. */
  line: number;
  /** Leading whitespace on the first physical line (not part of the key). */
  leadingWs: string;
  /** Escaped key text as it appears in the logical line. */
  rawKey: string;
  /** Exact separator between key and value on the logical line (`=`, ` = `, ` `, …). */
  separatorRaw: string;
  /** Newline ending the entry (`\n`, `\r\n`, `\r`, or empty at EOF). */
  newline: string;
  /** Value span for a single physical line. Absent when the entry is continued. */
  valueStart?: number;
  valueEnd?: number;
  continued: boolean;
  /** Entry raw text contains a real `\\uXXXX` escape. */
  usesUnicodeEscape: boolean;
  /** Entry raw text contains a non-ASCII code unit outside of escapes. */
  hasRawNonAscii: boolean;
  duplicate: boolean;
  invalid: boolean;
  invalidReason?: string;
}

export interface PropertiesIssue {
  line: number;
  message: string;
  kind: 'invalid-escape' | 'duplicate-key' | 'empty-key';
}

export interface PropertiesDocument {
  source: string;
  eol: PropertiesEol;
  entries: PropertiesEntry[];
  issues: PropertiesIssue[];
}

interface PhysicalLine {
  text: string;
  start: number;
  contentEnd: number;
  end: number;
  newline: string;
}

export function detectEol(source: string): PropertiesEol {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '\r') {
      if (source[i + 1] === '\n') {
        crlf++;
        i++;
      } else {
        cr++;
      }
    } else if (c === '\n') {
      lf++;
    }
  }
  if (crlf >= lf && crlf >= cr && crlf > 0) {
    return '\r\n';
  }
  if (cr > lf && cr > 0) {
    return '\r';
  }
  return '\n';
}

export function serializePropertiesDocument(doc: PropertiesDocument): string {
  return doc.source;
}

export function parsePropertiesDocument(source: string): PropertiesDocument {
  const entries: PropertiesEntry[] = [];
  const issues: PropertiesIssue[] = [];
  let index = 0;

  while (index < source.length) {
    const first = readPhysicalLine(source, index);
    if (!first) {
      break;
    }
    if (isBlankOrComment(first.text)) {
      index = first.end;
      continue;
    }

    const lines: PhysicalLine[] = [first];
    while (hasOddTrailingBackslash(lines[lines.length - 1]!.text)) {
      const next = readPhysicalLine(source, lines[lines.length - 1]!.end);
      if (!next) {
        break;
      }
      lines.push(next);
    }

    const entry = entryFromLines(source, lines);
    if (entry) {
      entries.push(entry);
      if (entry.invalid && entry.invalidReason) {
        issues.push({
          line: entry.line,
          message: entry.invalidReason,
          kind: entry.key ? 'invalid-escape' : 'empty-key',
        });
      }
    }
    index = lines[lines.length - 1]!.end;
  }

  const counts = new Map<string, number>();
  for (const entry of entries) {
    if (!entry.key) {
      continue;
    }
    counts.set(entry.key, (counts.get(entry.key) ?? 0) + 1);
  }
  for (const entry of entries) {
    if (entry.key && (counts.get(entry.key) ?? 0) > 1) {
      entry.duplicate = true;
      issues.push({
        line: entry.line,
        message: `Duplicate key "${entry.key}"`,
        kind: 'duplicate-key',
      });
    }
  }

  return { source, eol: detectEol(source), entries, issues };
}

function readPhysicalLine(source: string, index: number): PhysicalLine | undefined {
  if (index >= source.length) {
    return undefined;
  }
  const start = index;
  let i = index;
  while (i < source.length && source[i] !== '\n' && source[i] !== '\r') {
    i++;
  }
  const contentEnd = i;
  let newline = '';
  if (source[i] === '\r') {
    newline = '\r';
    i++;
    if (source[i] === '\n') {
      newline = '\r\n';
      i++;
    }
  } else if (source[i] === '\n') {
    newline = '\n';
    i++;
  }
  return {
    text: source.slice(start, contentEnd),
    start,
    contentEnd,
    end: i,
    newline,
  };
}

function isBlankOrComment(text: string): boolean {
  let i = 0;
  while (i < text.length && isPropertiesWhitespace(text[i]!)) {
    i++;
  }
  if (i >= text.length) {
    return true;
  }
  const c = text[i];
  return c === '#' || c === '!';
}

function isPropertiesWhitespace(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\f';
}

function hasOddTrailingBackslash(text: string): boolean {
  let count = 0;
  for (let i = text.length - 1; i >= 0 && text[i] === '\\'; i--) {
    count++;
  }
  return count % 2 === 1;
}

function stripLeadingWhitespace(text: string): { ws: string; rest: string } {
  let i = 0;
  while (i < text.length && isPropertiesWhitespace(text[i]!)) {
    i++;
  }
  return { ws: text.slice(0, i), rest: text.slice(i) };
}

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    const c = source[i];
    if (c === '\n' || c === '\r') {
      line++;
      if (c === '\r' && source[i + 1] === '\n') {
        i++;
      }
    }
  }
  return line;
}

interface UnescapeResult {
  text: string;
  invalid: boolean;
  reason?: string;
}

export function unescapePropertyText(raw: string): UnescapeResult {
  let out = '';
  let invalid = false;
  let reason: string | undefined;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]!;
    if (c !== '\\') {
      out += c;
      continue;
    }
    if (i === raw.length - 1) {
      invalid = true;
      reason = 'Dangling backslash';
      out += '\\';
      continue;
    }
    const next = raw[++i]!;
    if (next === 'u') {
      const hex = raw.slice(i + 1, i + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
        invalid = true;
        reason = 'Malformed \\u escape';
        out += 'u';
        out += hex;
        i += hex.length;
        continue;
      }
      out += String.fromCharCode(parseInt(hex, 16));
      i += 4;
      continue;
    }
    if (next === 't') {
      out += '\t';
    } else if (next === 'r') {
      out += '\r';
    } else if (next === 'n') {
      out += '\n';
    } else if (next === 'f') {
      out += '\f';
    } else {
      out += next;
    }
  }
  return { text: out, invalid, reason };
}

function splitLogicalLine(logical: string): {
  rawKey: string;
  separatorRaw: string;
  rawValue: string;
} {
  let keyLen = 0;
  let precedingBackslash = false;
  let hasSep = false;
  let valueStart = logical.length;

  while (keyLen < logical.length) {
    const c = logical[keyLen]!;
    if ((c === '=' || c === ':') && !precedingBackslash) {
      valueStart = keyLen + 1;
      hasSep = true;
      break;
    }
    if ((c === ' ' || c === '\t' || c === '\f') && !precedingBackslash) {
      valueStart = keyLen + 1;
      break;
    }
    precedingBackslash = c === '\\' ? !precedingBackslash : false;
    keyLen++;
  }

  while (valueStart < logical.length) {
    const c = logical[valueStart]!;
    if (c !== ' ' && c !== '\t' && c !== '\f') {
      if (!hasSep && (c === '=' || c === ':')) {
        hasSep = true;
      } else {
        break;
      }
    }
    valueStart++;
  }

  return {
    rawKey: logical.slice(0, keyLen),
    separatorRaw: logical.slice(keyLen, valueStart),
    rawValue: logical.slice(valueStart),
  };
}

function analyzeRaw(raw: string): { usesUnicodeEscape: boolean; hasRawNonAscii: boolean } {
  let usesUnicodeEscape = false;
  let hasRawNonAscii = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]!;
    if (escaped) {
      if (c === 'u') {
        const hex = raw.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          if (parseInt(hex, 16) > 0x7e) {
            usesUnicodeEscape = true;
          }
          i += 4;
        }
      }
      escaped = false;
      continue;
    }
    if (c === '\\') {
      escaped = true;
      continue;
    }
    if (c.charCodeAt(0) > 0x7e) {
      hasRawNonAscii = true;
    }
  }
  return { usesUnicodeEscape, hasRawNonAscii };
}

function entryFromLines(source: string, lines: PhysicalLine[]): PropertiesEntry | undefined {
  const first = lines[0]!;
  const last = lines[lines.length - 1]!;
  const { ws, rest } = stripLeadingWhitespace(first.text);
  let logical = hasOddTrailingBackslash(first.text) ? rest.slice(0, -1) : rest;
  for (let i = 1; i < lines.length; i++) {
    const piece = stripLeadingWhitespace(lines[i]!.text).rest;
    logical += hasOddTrailingBackslash(lines[i]!.text) ? piece.slice(0, -1) : piece;
  }

  if (logical.length === 0) {
    return undefined;
  }

  const split = splitLogicalLine(logical);
  const keyDecoded = unescapePropertyText(split.rawKey);
  const valueDecoded = unescapePropertyText(split.rawValue);
  const invalid = keyDecoded.invalid || valueDecoded.invalid || keyDecoded.text.length === 0;
  const invalidReason = !keyDecoded.text
    ? 'Empty key'
    : keyDecoded.reason ?? valueDecoded.reason;

  const continued = lines.length > 1 || hasOddTrailingBackslash(first.text);
  const rawSpan = source.slice(first.start, last.contentEnd);
  const analysis = analyzeRaw(rawSpan);

  let valueStart: number | undefined;
  let valueEnd: number | undefined;
  if (!continued) {
    valueStart = first.start + ws.length + split.rawKey.length + split.separatorRaw.length;
    valueEnd = first.contentEnd;
  }

  return {
    key: keyDecoded.text,
    value: valueDecoded.text,
    start: first.start,
    end: last.end,
    contentEnd: last.contentEnd,
    line: lineNumberAt(source, first.start),
    leadingWs: ws,
    rawKey: split.rawKey,
    separatorRaw: split.separatorRaw,
    newline: last.newline,
    valueStart,
    valueEnd,
    continued,
    usesUnicodeEscape: analysis.usesUnicodeEscape,
    hasRawNonAscii: analysis.hasRawNonAscii,
    duplicate: false,
    invalid,
    invalidReason,
  };
}

function toUnicodeEscape(codeUnit: number): string {
  return `\\u${codeUnit.toString(16).toUpperCase().padStart(4, '0')}`;
}

export interface EncodePropertyOptions {
  /** Encode non-ASCII code units as `\\uXXXX` (UTF-16 code units, surrogate pairs for emoji). */
  escapeUnicode: boolean;
  /** When true, escape every space (keys). Values escape only leading spaces. */
  escapeAllSpaces: boolean;
  /** Escape `=` and `:` (keys). */
  escapeSeparators: boolean;
}

/**
 * Encode a logical key or value.
 * Values: leading spaces, `\`, `#`/`!` at the start, newlines and other controls.
 * Keys: also spaces, `=`, and `:`.
 * A literal `\u` is written as `\\u` so it does not become an escape.
 */
export function encodePropertyText(text: string, options: EncodePropertyOptions): string {
  let out = '';
  let i = 0;
  if (!options.escapeAllSpaces) {
    while (i < text.length && text[i] === ' ') {
      out += '\\ ';
      i++;
    }
    if (i === 0 && (text[0] === '#' || text[0] === '!')) {
      out += `\\${text[0]}`;
      i++;
    }
  }
  for (; i < text.length; i++) {
    const c = text[i]!;
    const cu = text.charCodeAt(i);
    if (c === '\\') {
      out += '\\\\';
      continue;
    }
    if (c === ' ' && options.escapeAllSpaces) {
      out += '\\ ';
      continue;
    }
    if (c === '\t') {
      out += '\\t';
      continue;
    }
    if (c === '\n') {
      out += '\\n';
      continue;
    }
    if (c === '\r') {
      out += '\\r';
      continue;
    }
    if (c === '\f') {
      out += '\\f';
      continue;
    }
    if ((c === '#' || c === '!') && options.escapeAllSpaces) {
      out += `\\${c}`;
      continue;
    }
    if ((c === '=' || c === ':') && options.escapeSeparators) {
      out += `\\${c}`;
      continue;
    }
    if (cu < 0x20 || (options.escapeUnicode && cu > 0x7e)) {
      out += toUnicodeEscape(cu);
      continue;
    }
    out += c;
  }
  return out;
}

export function encodePropertyKey(text: string, escapeUnicode: boolean): string {
  return encodePropertyText(text, {
    escapeUnicode,
    escapeAllSpaces: true,
    escapeSeparators: true,
  });
}

export function encodePropertyValue(text: string, escapeUnicode: boolean): string {
  return encodePropertyText(text, {
    escapeUnicode,
    escapeAllSpaces: false,
    escapeSeparators: false,
  });
}

/** Unicode escapes for new text when the file has non-ASCII only via `\\uXXXX`. */
export function documentPrefersUnicodeEscapes(source: string): boolean {
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) > 0x7e) {
      return false;
    }
  }
  const analysis = analyzeRaw(source);
  return analysis.usesUnicodeEscape && !analysis.hasRawNonAscii;
}

export function entryPrefersUnicodeEscapes(source: string, entry: PropertiesEntry): boolean {
  if (entry.hasRawNonAscii) {
    return false;
  }
  if (entry.usesUnicodeEscape) {
    return true;
  }
  return documentPrefersUnicodeEscapes(source);
}

/** Prefix shared with sibling keys: through the last `.` or `/`, including the separator. */
export function siblingKeyPrefix(key: string): string {
  const slash = key.lastIndexOf('/');
  const dot = key.lastIndexOf('.');
  const cut = Math.max(slash, dot);
  if (cut <= 0) {
    return '';
  }
  return key.slice(0, cut + 1);
}
