import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';

import type { FindNodeMatch } from './find-nodes.js';

export function filterFindNodeMatchesForExport(
  matches: FindNodeMatch[],
  workspaceRoot?: string,
): FindNodeMatch[] {
  if (!workspaceRoot) {
    return matches;
  }
  const rules = loadCursorIgnoreRules(workspaceRoot);
  if (!rules) {
    return matches;
  }
  return matches.filter((m) => !isPathIgnored(m.provenance.file, rules));
}