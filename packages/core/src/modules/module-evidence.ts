import { normalizeWorkspaceRelativePath } from './module-paths.js';
import type { ModuleEvidence } from './types.js';

export function dedupeEvidence(evidence: ModuleEvidence[]): ModuleEvidence[] {
  const seen = new Set<string>();
  const out: ModuleEvidence[] = [];
  for (const ev of evidence) {
    const file = normalizeWorkspaceRelativePath(ev.file);
    const key = `${file}|${ev.line}|${ev.detail}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({ ...ev, file });
  }
  return out;
}