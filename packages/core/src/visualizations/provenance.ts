import type { Provenance } from '../model/provenance.js';

import type { VisualizationProvenance } from './types.js';

export function visualizationProvenance(source?: Provenance): VisualizationProvenance {
  if (!source || !source.file) {
    return {};
  }
  return {
    file: source.file,
    line: source.line,
    confidence: source.confidence,
  };
}