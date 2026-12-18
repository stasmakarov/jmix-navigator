import yaml from 'js-yaml';

import type { ConfigFormat, ParsedConfigDocument, ParsedConfigProperty } from './types.js';

const FILENAME_PROFILE_RE = /^application-(?<profile>[a-zA-Z0-9._-]+)\.(ya?ml)$/i;
const FILENAME_BASE_RE = /^application\.(ya?ml)$/i;

export interface ParseApplicationYamlInput {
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

function flattenObject(
  obj: unknown,
  prefix: string,
  out: Map<string, string>,
): void {
  if (obj === null || obj === undefined) {
    return;
  }
  if (typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) {
      out.set(prefix, String(obj));
    }
    return;
  }
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      flattenObject(value, path, out);
    } else if (Array.isArray(value)) {
      out.set(path, value.map(String).join(','));
    } else if (value !== undefined) {
      out.set(path, String(value));
    }
  }
}

function lineForKey(content: string, key: string, searchFromLine: number): number {
  const last = key.split('.').pop() ?? key;
  const lines = content.split(/\r\n|\n|\r/);
  const keyRe = new RegExp(`^\\s*${escapeRegExp(last)}\\s*:`);
  for (let i = Math.max(0, searchFromLine - 1); i < lines.length; i++) {
    if (keyRe.test(lines[i] ?? '')) {
      return i + 1;
    }
  }
  return Math.max(1, searchFromLine);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitYamlDocuments(content: string): { text: string; startLine: number }[] {
  const lines = content.split(/\r\n|\n|\r/);
  const docs: { text: string; startLine: number }[] = [];
  let start = 0;
  let startLine = 1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (i > 0 && /^\s*---\s*$/.test(line)) {
      docs.push({
        text: lines.slice(start, i).join('\n'),
        startLine,
      });
      start = i + 1;
      startLine = i + 2;
    }
  }
  docs.push({ text: lines.slice(start).join('\n'), startLine });
  return docs.filter((d) => d.text.trim().length > 0 || docs.length === 1);
}

export function parseApplicationYamlFile(input: ParseApplicationYamlInput): ParsedConfigDocument[] {
  const fileName = input.repoRelativePath.split('/').pop() ?? input.repoRelativePath;
  const filenameProfile = extractFilenameProfile(fileName);
  const format: ConfigFormat = 'yaml';

  if (input.ignored) {
    return [
      {
        uri: input.repoRelativePath,
        ordinal: 0,
        format,
        location: input.location,
        filenameProfile,
        ignored: true,
        properties: [],
        issues: ['cursorignore'],
      },
    ];
  }

  const docParts = splitYamlDocuments(input.content);
  const documents: ParsedConfigDocument[] = [];

  docParts.forEach((part, ordinal) => {
    let parsed: unknown;
    try {
      parsed = yaml.load(part.text, { schema: yaml.DEFAULT_SCHEMA });
    } catch {
      documents.push({
        uri: input.repoRelativePath,
        ordinal,
        format,
        location: input.location,
        filenameProfile,
        ignored: false,
        properties: [],
        issues: ['yaml-parse-error'],
      });
      return;
    }

    const flat = new Map<string, string>();
    flattenObject(parsed, '', flat);

    let onProfile: string | undefined;
    const activate = flat.get('spring.config.activate.on-profile');
    if (activate) {
      onProfile = activate;
      flat.delete('spring.config.activate.on-profile');
    }
    const onCloud = flat.get('spring.config.activate.on-cloud-platform');
    if (onCloud) {
      flat.delete('spring.config.activate.on-cloud-platform');
    }

    const keyCounts = new Map<string, number>();
    const properties: ParsedConfigProperty[] = [];
    for (const [key, rawValue] of flat) {
      const count = (keyCounts.get(key) ?? 0) + 1;
      keyCounts.set(key, count);
      const line = lineForKey(part.text, key, part.startLine);
      properties.push({
        key,
        rawValue,
        source: { file: input.repoRelativePath, line },
        sourceProfile: onProfile ?? filenameProfile,
        documentOrdinal: ordinal,
        duplicateOfKey: count > 1,
        placeholderRefs: findPlaceholders(rawValue),
      });
    }

    documents.push({
      uri: input.repoRelativePath,
      ordinal,
      format,
      location: input.location,
      filenameProfile,
      onProfile,
      onCloudPlatform: onCloud,
      ignored: false,
      properties,
      issues: [],
    });
  });

  return documents;
}