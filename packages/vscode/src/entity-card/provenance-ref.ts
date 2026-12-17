import type { Provenance } from '@jmix-navigator/core';

import type { ProvenanceRef } from './types.js';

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