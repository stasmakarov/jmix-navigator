import type { Provenance } from '../model/index.js';

/** Render `` `file:line` (confidence) `` for agent-facing context. */
export function formatProvenance(p: Provenance): string {
  const end =
    p.endLine !== undefined && p.endLine !== p.line ? `-${p.endLine}` : '';
  return `\`${p.file}:${p.line}${end}\` (${p.confidence})`;
}