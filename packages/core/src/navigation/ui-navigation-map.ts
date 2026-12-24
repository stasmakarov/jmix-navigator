import { readFileSync } from 'node:fs';
import path from 'node:path';

import { loadCursorIgnoreRules } from '../context/cursorignore.js';
import type { ProjectScanResult } from '../model/index.js';
import { SCHEMA_VERSION } from '../model/index.js';
import { applyCursorIgnoreToUiNavigationMap, shouldSkipPath } from './filter-cursorignore.js';
import { extractJavaNavigationEdges } from './extract-java-navigation.js';
import { extractXmlNavigationEdges } from './extract-xml-navigation.js';
import { buildMenuOpensViewEdges } from './menu-edges.js';
import type {
  BuildUiNavigationMapOptions,
  UiNavigationMap,
  UiNavigationEdge,
} from './types.js';
import { applyDialogModeTargetKind } from './dialog-mode.js';
import { computeUnreachableViewCandidates } from './unreachable.js';
import { ViewIndex } from './view-index.js';

function readRepoFile(projectRoot: string, repoRelative: string): string | undefined {
  const posix = repoRelative.replace(/\\/g, '/');
  try {
    return readFileSync(path.join(projectRoot, posix), 'utf8');
  } catch {
    return undefined;
  }
}

function dedupeEdges(edges: UiNavigationEdge[]): UiNavigationEdge[] {
  const map = new Map<string, UiNavigationEdge>();
  for (const edge of edges) {
    const key = [
      edge.kind,
      edge.fromViewId,
      edge.toViewId ?? '',
      edge.targetClassFqn ?? '',
      edge.targetEntityFqn ?? '',
      edge.targetExpression ?? '',
      edge.sourceKind,
    ].join('\0');
    const existing = map.get(key);
    if (!existing) {
      map.set(key, edge);
      continue;
    }
    const mergedEvidence = [...existing.evidence];
    for (const ev of edge.evidence) {
      if (!mergedEvidence.some((e) => e.file === ev.file && e.line === ev.line)) {
        mergedEvidence.push(ev);
      }
    }
    map.set(key, { ...existing, evidence: mergedEvidence });
  }
  return [...map.values()].sort(
    (a, b) =>
      a.kind.localeCompare(b.kind) ||
      a.fromViewId.localeCompare(b.fromViewId) ||
      (a.toViewId ?? '').localeCompare(b.toViewId ?? ''),
  );
}

/**
 * Build UI navigation projection: menu → view, view navigations, dialogs, and unreachable candidates.
 */
export function buildUiNavigationMap(
  projectRoot: string,
  model: ProjectScanResult,
  options: BuildUiNavigationMapOptions = {},
): UiNavigationMap {
  const respectCursorIgnore = options.respectCursorIgnore ?? true;
  const root = path.resolve(projectRoot);
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(root) : undefined;
  const index = new ViewIndex(model);
  const fileContents = new Map<string, string>();
  const edges: UiNavigationEdge[] = [];

  const loadFile = (repoRelative: string | undefined): string | undefined => {
    if (!repoRelative) {
      return undefined;
    }
    const posix = repoRelative.replace(/\\/g, '/');
    if (ignoreRules && shouldSkipPath(posix, ignoreRules)) {
      return undefined;
    }
    if (fileContents.has(posix)) {
      return fileContents.get(posix);
    }
    const text = readRepoFile(root, posix);
    if (text !== undefined) {
      fileContents.set(posix, text);
    }
    return text;
  };

  for (const item of model.menuItems) {
    loadFile(item.provenance.file);
  }
  edges.push(...buildMenuOpensViewEdges(model.menuItems, fileContents));

  for (const view of model.views) {
    if (view.controllerFile) {
      const source = loadFile(view.controllerFile);
      if (source) {
        edges.push(
          ...extractJavaNavigationEdges({
            source,
            file: view.controllerFile.replace(/\\/g, '/'),
            fromViewId: view.viewId,
            index,
          }),
        );
      }
    }
    if (view.descriptorFile) {
      const source = loadFile(view.descriptorFile);
      if (source) {
        edges.push(
          ...extractXmlNavigationEdges({
            source,
            file: view.descriptorFile.replace(/\\/g, '/'),
            fromViewId: view.viewId,
            index,
          }),
        );
      }
    }
  }

  const mergedEdges = applyDialogModeTargetKind(dedupeEdges(edges), model.views, fileContents);
  let map: UiNavigationMap = {
    schemaVersion: SCHEMA_VERSION,
    edges: mergedEdges,
    unreachableViewCandidates: computeUnreachableViewCandidates(model.views, mergedEdges),
  };

  if (ignoreRules) {
    map = applyCursorIgnoreToUiNavigationMap(map, ignoreRules);
    map = {
      ...map,
      unreachableViewCandidates: computeUnreachableViewCandidates(model.views, map.edges),
    };
  }

  return map;
}

export { renderUiNavigationMermaid } from './render-mermaid.js';