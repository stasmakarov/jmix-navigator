import path from 'node:path';

import type {
  GradleModuleInfo,
  ScanGap,
  UnresolvedReference,
  ViewDataContainerFact,
  ViewFact,
} from '../model/index.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { loadDescriptorParseCache, linkViewsFromDescriptors } from './view/link-views.js';

export interface ViewScanAccum {
  views: ViewFact[];
  viewDataContainers: ViewDataContainerFact[];
  gaps: ScanGap[];
  unresolved: UnresolvedReference[];
}

export async function scanViews(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
  controllerViews: ViewFact[],
): Promise<ViewScanAccum> {
  const root = path.resolve(workspaceRoot);
  const { parseByPath, gaps: parseGaps } = await loadDescriptorParseCache(
    root,
    modules,
    (abs) => readTextFileOrNull(abs),
  );

  const linked = linkViewsFromDescriptors(controllerViews, modules, parseByPath);

  return {
    views: linked.views,
    viewDataContainers: linked.viewDataContainers,
    gaps: [...parseGaps, ...linked.gaps],
    unresolved: linked.unresolved,
  };
}