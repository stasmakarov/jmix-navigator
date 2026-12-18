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

const ACTIVATE_ON_PROFILE = 'spring.config.activate.on-profile';
const ACTIVATE_ON_CLOUD = 'spring.config.activate.on-cloud-platform';

function flattenObject(
  obj: unknown,
  prefix: string,
  out: Map<string, string>,
  lists: Map<string, string[]>,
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
      flattenObject(value, path, out, lists);
    } else if (Array.isArray(value)) {
      lists.set(path, value.map(String));
      value.forEach((item, i) => {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          flattenObject(item, `${path}[${i}]`, out, lists);
        } else if (item !== undefined && item !== null) {
          out.set(`${path}[${i}]`, String(item));
        }
      });
      out.set(path, value.map(String).join(','));
    } else if (value !== undefined) {
      out.set(path, String(value));
    }
  }
}

function lineForKey(content: string, key: string, _searchFromLine: number, startLine = 1): number {
  const last = key.split('.').pop() ?? key;
  const lines = content.split(/\r\n|\n|\r/);
  const keyRe = new RegExp(`^\\s*${escapeRegExp(last)}\\s*:`);
  for (let i = 0; i < lines.length; i++) {
    if (keyRe.test(lines[i] ?? '')) {
      return i + startLine;
    }
  }
  return startLine;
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
    const lists = new Map<string, string[]>();
    flattenObject(parsed, '', flat, lists);

    let onProfile: string | undefined;
    const activateList = lists.get(ACTIVATE_ON_PROFILE);
    const activate = flat.get(ACTIVATE_ON_PROFILE);
    if (activateList && activateList.length > 0) {
      // A list of expressions: the document is active when at least one matches.
      onProfile = activateList.join(',');
    } else if (activate) {
      onProfile = activate;
    }
    flat.delete(ACTIVATE_ON_PROFILE);
    const onCloud = flat.get(ACTIVATE_ON_CLOUD);
    if (onCloud) {
      flat.delete(ACTIVATE_ON_CLOUD);
    }

    const keyCounts = new Map<string, number>();
    const properties: ParsedConfigProperty[] = [];
    for (const [key, rawValue] of flat) {
      const count = (keyCounts.get(key) ?? 0) + 1;
      keyCounts.set(key, count);
      const line = lineForKey(part.text, key, 1, part.startLine);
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
      ignored: input.ignored,
      properties,
      issues: input.ignored ? ['cursorignore'] : [],
    });
  });

  return documents;
}