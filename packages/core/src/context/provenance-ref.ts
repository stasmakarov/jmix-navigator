import type { Provenance } from '../model/index.js';

import type { ProvenanceRef } from './entity-card-types.js';

export function toProvenanceRef(p: Provenance): ProvenanceRef {
  return {
    file: p.file,
    line: p.line,
    endLine: p.endLine,
    confidence: p.confidence,
  };
}

export function provenanceFromPath(
  file: string | undefined,
  line: number | undefined,
  confidence: Provenance['confidence'] = 'heuristic',
): ProvenanceRef | undefined {
  if (!file) {
    return undefined;
  }
  return {
    file,
    line: line ?? 1,
    confidence,
  };
}