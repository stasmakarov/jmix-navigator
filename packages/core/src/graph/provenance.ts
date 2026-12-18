import type { Provenance } from '../model/provenance.js';

import type { GraphProvenance, GraphResolutionStatus } from './types.js';

export function graphProvenanceFromProvenance(
  provenance: Provenance,
  extractor: string,
  resolution?: GraphResolutionStatus,
): GraphProvenance {
  return {
    source: {
      file: provenance.file,
      range: {
        line: provenance.line,
        column: provenance.column,
        endLine: provenance.endLine,
      },
    },
    extractor,
    confidence: provenance.confidence,
    ...(resolution !== undefined ? { resolution } : {}),
  };
}