import type { ScanUnresolvedKind, UnresolvedReference } from '../model/issues.js';
import type { Provenance } from '../model/provenance.js';
import type { GraphProvenance } from '../graph/types.js';
import type { ProjectScanResult } from '../model/index.js';
import { candidateNodeIdsForUnresolved } from './unresolved-candidates.js';
import { filterUnresolvedForExport } from '../check/prepare-check-export.js';

import { moduleIdForRepoPath, moduleNameForId } from './module-for-path.js';

export interface ListUnresolvedRow {
  id: string;
  kind: ScanUnresolvedKind;
  reference: string;
  reason: string;
  candidateIds: string[];
  source: {
    file: string;
    range: { line: number; column?: number; endLine?: number };
  };
  provenance: Pick<GraphProvenance, 'source' | 'extractor' | 'confidence'>;
  module?: string;
}

export interface ListUnresolvedOptions {
  workspaceRoot: string;
  module?: string;
  kind?: string;
}

export interface ListUnresolvedResult {
  items: ListUnresolvedRow[];
}

function rowId(ref: UnresolvedReference): string {
  const file = ref.fromPath ?? ref.provenance?.file ?? '';
  const line = ref.provenance?.line ?? 0;
  return `unresolved:${ref.kind}:${file}:${line}:${ref.symbol ?? ''}`;
}

function toRow(scan: ProjectScanResult, ref: UnresolvedReference): ListUnresolvedRow {
  const file = ref.fromPath ?? ref.provenance?.file ?? '';
  const prov: Provenance = ref.provenance ?? {
    file,
    line: 1,
    confidence: 'explicit',
  };
  const moduleId = file ? moduleIdForRepoPath(file, scan.modules) : 'module:root';
  return {
    id: rowId(ref),
    kind: ref.kind,
    reference: ref.symbol ?? '',
    reason: ref.message,
    candidateIds: candidateNodeIdsForUnresolved(scan, ref),
    source: {
      file,
      range: {
        line: prov.line,
        column: prov.column,
        endLine: prov.endLine,
      },
    },
    provenance: {
      source: {
        file,
        range: {
          line: prov.line,
          column: prov.column,
          endLine: prov.endLine,
        },
      },
      extractor: 'scanner/unresolved-reference',
      confidence: prov.confidence,
    },
    module: moduleNameForId(moduleId, scan.modules),
  };
}

function sortRows(a: ListUnresolvedRow, b: ListUnresolvedRow): number {
  return (
    a.source.file.localeCompare(b.source.file) ||
    a.source.range.line - b.source.range.line ||
    a.id.localeCompare(b.id)
  );
}

export function listUnresolvedReferences(
  scan: ProjectScanResult,
  options: ListUnresolvedOptions,
): ListUnresolvedResult {
  const exported = filterUnresolvedForExport(scan.unresolved, options.workspaceRoot);
  let rows = exported.items.map((ref) => toRow(scan, ref));

  if (options.module) {
    rows = rows.filter((r) => r.module === options.module);
  }
  if (options.kind) {
    rows = rows.filter((r) => r.kind === options.kind);
  }

  rows.sort(sortRows);
  return { items: rows };
}