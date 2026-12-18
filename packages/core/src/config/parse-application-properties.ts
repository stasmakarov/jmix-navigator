import type { ConfigFormat, ParsedConfigDocument, ParsedConfigProperty } from './types.js';
import { extractActivationProperties } from './activation.js';

// Boot: separator has no leading whitespace and exactly three hyphens.
const DOC_SEP_RE = /^[!#]---\s*$/;

const FILENAME_PROFILE_RE = /^application-(?<profile>[a-zA-Z0-9._-]+)\.properties$/i;
const FILENAME_BASE_RE = /^application\.properties$/i;

export interface ParseApplicationPropertiesInput {
  content: string;
  repoRelativePath: string;
  location: string;
  ignored: boolean;
}

function extractFilenameProfile(fileName: string): string | undefined {
  const base = fileName.split('/').pop() ?? fileName;
  if (FILENAME_BASE_RE.test(base)) {
    return undefined;
  }
  const m = base.match(FILENAME_PROFILE_RE);
  return m?.groups?.profile;
}

function findPlaceholders(value: string): string[] {
  const refs: string[] = [];
  const re = /\$\{([^}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    refs.push(m[0]!);
  }
  return refs;
}

export function parseApplicationPropertiesFile(
  input: ParseApplicationPropertiesInput,
): ParsedConfigDocument[] {
  const fileName = input.repoRelativePath.split('/').pop() ?? input.repoRelativePath;
  const filenameProfile = extractFilenameProfile(fileName);
  const format: ConfigFormat = 'properties';

  const lines = input.content.split(/\r\n|\n|\r/);
  const documents: ParsedConfigDocument[] = [];
  let docOrdinal = 0;
  let docStartLine = 1;
  let properties: ParsedConfigProperty[] = [];
  const keyCounts = new Map<string, number>();

  const flushDocument = (endLine: number) => {
    documents.push({
      uri: input.repoRelativePath,
      ordinal: docOrdinal,
      format,
      location: input.location,
      filenameProfile,
      ignored: false,
      properties,
      issues: [],
    });
    docOrdinal++;
    properties = [];
    keyCounts.clear();
    docStartLine = endLine + 1;
  };

  let lineIndex = 0;
  let pendingKey: string | undefined;
  let pendingKeyLine = 0;
  let valueParts: string[] = [];

  const flushEntry = () => {
    if (pendingKey === undefined) {
      return;
    }
    const rawValue = valueParts.join('');
    const count = (keyCounts.get(pendingKey) ?? 0) + 1;
    keyCounts.set(pendingKey, count);
    properties.push({
      key: pendingKey,
      rawValue,
      source: { file: input.repoRelativePath, line: pendingKeyLine },
      sourceProfile: filenameProfile,
      documentOrdinal: docOrdinal,
      duplicateOfKey: count > 1,
      placeholderRefs: findPlaceholders(rawValue),
    });
    pendingKey = undefined;
    valueParts = [];
  };

  while (lineIndex < lines.length) {
    const physicalLine = lines[lineIndex] ?? '';
    const lineNo = lineIndex + 1;
    lineIndex++;

    if (DOC_SEP_RE.test(physicalLine)) {
      flushEntry();
      flushDocument(lineNo);
      continue;
    }

    const trimmed = physicalLine.trim();
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      continue;
    }

    if (pendingKey !== undefined && physicalLine.endsWith('\\')) {
      valueParts.push(physicalLine.slice(0, -1));
      continue;
    }

    if (pendingKey !== undefined) {
      valueParts.push(physicalLine);
      flushEntry();
      continue;
    }

    const sepEq = findUnescapedSeparator(physicalLine, '=');
    const sepCol = findUnescapedSeparator(physicalLine, ':');
    let sepIdx = -1;
    if (sepEq >= 0 && sepCol >= 0) {
      sepIdx = Math.min(sepEq, sepCol);
    } else {
      sepIdx = sepEq >= 0 ? sepEq : sepCol;
    }
    if (sepIdx < 0) {
      continue;
    }

    const key = physicalLine.slice(0, sepIdx).trim();
    const valuePart = physicalLine.slice(sepIdx + 1);
    pendingKey = key;
    pendingKeyLine = lineNo;
    if (valuePart.endsWith('\\')) {
      valueParts.push(valuePart.slice(0, -1));
    } else {
      valueParts.push(valuePart);
      flushEntry();
    }
  }

  flushEntry();
  if (properties.length > 0 || documents.length === 0) {
    documents.push({
      uri: input.repoRelativePath,
      ordinal: docOrdinal,
      format,
      location: input.location,
      filenameProfile,
      ignored: false,
      properties,
      issues: [],
    });
  }

  void docStartLine;
  for (const doc of documents) {
    extractActivationProperties(doc);
    if (input.ignored) {
      doc.ignored = true;
      doc.issues.push('cursorignore');
    }
  }
  return documents;
}

function findUnescapedSeparator(line: string, sep: string): number {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') {
      i++;
      continue;
    }
    if (line[i] === sep) {
      return i;
    }
  }
  return -1;
}