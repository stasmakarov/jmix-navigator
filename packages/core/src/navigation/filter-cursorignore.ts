import type { CursorIgnoreRules } from '../context/cursorignore.js';
import { isPathIgnored } from '../context/cursorignore.js';
import type { UiNavigationEdge, UiNavigationMap } from './types.js';

function normalize(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.\//, '');
}

function filterEdge(edge: UiNavigationEdge, rules: CursorIgnoreRules): UiNavigationEdge | undefined {
  const evidence = edge.evidence.filter((ev) => !isPathIgnored(normalize(ev.file), rules));
  if (evidence.length === 0) {
    return undefined;
  }
  return { ...edge, evidence };
}

export function applyCursorIgnoreToUiNavigationMap(
  map: UiNavigationMap,
  rules: CursorIgnoreRules,
): UiNavigationMap {
  const edges = map.edges
    .map((e) => filterEdge(e, rules))
    .filter((e): e is UiNavigationEdge => e !== undefined)
    .sort((a, b) =>
      a.kind.localeCompare(b.kind) ||
      a.fromViewId.localeCompare(b.fromViewId) ||
      (a.toViewId ?? '').localeCompare(b.toViewId ?? ''),
    );
  return { ...map, edges };
}

export function shouldSkipPath(file: string, rules: CursorIgnoreRules | undefined): boolean {
  if (!rules) {
    return false;
  }
  return isPathIgnored(normalize(file), rules);
}