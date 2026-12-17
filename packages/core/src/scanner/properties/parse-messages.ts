import type { MessageEntryFact, Provenance, ScanGap } from '../../model/index.js';
import { messageEntryNodeId } from '../../model/index.js';

export interface ParsedMessageBundle {
  entries: MessageEntryFact[];
  gaps: ScanGap[];
}

export function parseMessagePropertiesFile(
  source: string,
  repoRelativePath: string,
  moduleId: string,
  bundleId: string,
  locale: string,
  packagePrefix: string | undefined,
): ParsedMessageBundle {
  const entries: MessageEntryFact[] = [];
  const gaps: ScanGap[] = [];
  const lines = source.split(/\r\n|\n|\r/);
  let lineIndex = 0;
  let pendingKey: string | undefined;
  let pendingKeyLine = 0;
  let valueParts: string[] = [];

  const flush = () => {
    if (pendingKey === undefined) {
      return;
    }
    const value = unescapePropertyValue(valueParts.join(''));
    const provenance: Provenance = {
      file: repoRelativePath,
      line: pendingKeyLine,
      confidence: 'explicit',
    };
    entries.push({
      id: messageEntryNodeId(bundleId, pendingKey),
      bundleId,
      locale,
      key: pendingKey,
      value,
      file: repoRelativePath,
      line: pendingKeyLine,
      moduleId,
      packagePrefix,
      provenance,
    });
    pendingKey = undefined;
    valueParts = [];
  };

  while (lineIndex < lines.length) {
    const physicalLine = lines[lineIndex] ?? '';
    lineIndex++;
    const lineNo = lineIndex;

    const trimmed = physicalLine.trim();
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('!')) {
      continue;
    }

    if (pendingKey !== undefined && physicalLine.endsWith('\\')) {
      valueParts.push(physicalLine.slice(0, -1));
      continue;
    }

    const logical = pendingKey !== undefined ? physicalLine : physicalLine;
    const keyLine = pendingKey !== undefined ? pendingKeyLine : lineNo;

    if (pendingKey !== undefined) {
      valueParts.push(logical);
      flush();
      continue;
    }

    const sepEq = findUnescapedSeparator(logical, '=');
    const sepCol = findUnescapedSeparator(logical, ':');
    let sepIdx = -1;
    if (sepEq >= 0 && sepCol >= 0) {
      sepIdx = Math.min(sepEq, sepCol);
    } else {
      sepIdx = sepEq >= 0 ? sepEq : sepCol;
    }
    if (sepIdx < 0) {
      gaps.push({
        kind: 'unsupported-construct',
        message: `Properties line without = or : separator`,
        path: repoRelativePath,
        provenance: { file: repoRelativePath, line: lineNo, confidence: 'explicit' },
      });
      continue;
    }

    const key = logical.slice(0, sepIdx).trimEnd();
    const valuePart = logical.slice(sepIdx + 1).trimStart();
    if (!key) {
      continue;
    }

    if (valuePart.endsWith('\\')) {
      pendingKey = key;
      pendingKeyLine = lineNo;
      valueParts.push(valuePart.slice(0, -1));
      continue;
    }

    const provenance: Provenance = {
      file: repoRelativePath,
      line: keyLine,
      confidence: 'explicit',
    };
    entries.push({
      id: messageEntryNodeId(bundleId, key),
      bundleId,
      locale,
      key,
      value: unescapePropertyValue(valuePart),
      file: repoRelativePath,
      line: keyLine,
      moduleId,
      packagePrefix,
      provenance,
    });
  }

  if (pendingKey !== undefined) {
    flush();
  }

  entries.sort((a, b) => a.id.localeCompare(b.id));
  return { entries, gaps };
}

function findUnescapedSeparator(line: string, ch: string): number {
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (c === '\\') {
      escaped = true;
      continue;
    }
    if (c === ch) {
      return i;
    }
  }
  return -1;
}

function unescapePropertyValue(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== '\\' || i === raw.length - 1) {
      out += c;
      continue;
    }
    const next = raw[++i];
    switch (next) {
      case 'n':
        out += '\n';
        break;
      case 't':
        out += '\t';
        break;
      case 'r':
        out += '\r';
        break;
      case 'f':
        out += '\f';
        break;
      case 'u': {
        const hex = raw.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16));
          i += 4;
        } else {
          out += next;
        }
        break;
      }
      default:
        out += next;
    }
  }
  return out;
}

export function messageBundleMetadataFromPath(
  repoRelativePath: string,
): { logicalName: string; locale: string; packagePrefix?: string } {
  const posix = repoRelativePath.replace(/\\/g, '/');
  const fileName = posix.split('/').pop() ?? 'messages.properties';
  const localeMatch = fileName.match(/^messages(?:_([A-Za-z0-9_-]+))?\.properties$/);
  const locale = localeMatch?.[1] ?? '';
  const resourcesIdx = posix.indexOf('src/main/resources/');
  let packagePrefix: string | undefined;
  if (resourcesIdx >= 0) {
    const after = posix.slice(resourcesIdx + 'src/main/resources/'.length);
    const dir = after.includes('/') ? after.slice(0, after.lastIndexOf('/')) : '';
    if (dir) {
      packagePrefix = dir.replace(/\//g, '.');
    }
  }
  return { logicalName: 'messages', locale, packagePrefix };
}