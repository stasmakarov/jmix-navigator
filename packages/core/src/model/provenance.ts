/** How a fact was obtained (all `file` paths are repo-relative POSIX; lines are 1-based). */
export type ProvenanceConfidence = 'explicit' | 'derived' | 'heuristic';

export interface Provenance {
  file: string;
  line: number;
  endLine?: number;
  column?: number;
  confidence: ProvenanceConfidence;
}