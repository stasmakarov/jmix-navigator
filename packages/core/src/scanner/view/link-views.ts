import path from 'node:path';

import type {
  GradleModuleInfo,
  ScanGap,
  UnresolvedReference,
  ViewDataContainerFact,
  ViewFact,
} from '../../model/index.js';
import type { ParsedViewDescriptor } from '../xml/parse-view-descriptor.js';
import {
  isFlowUiFragmentDescriptorXml,
  parseViewDescriptorXml,
} from '../xml/parse-view-descriptor.js';
import {
  packageFromJavaFile,
  pickExistingDescriptorPath,
  resolveDescriptorCandidates,
} from './descriptor-path.js';

export interface LinkedViewsResult {
  views: ViewFact[];
  viewDataContainers: ViewDataContainerFact[];
  gaps: ScanGap[];
  unresolved: UnresolvedReference[];
}

export function linkViewsFromDescriptors(
  controllerViews: ViewFact[],
  modules: GradleModuleInfo[],
  parseByPath: Map<string, ParsedViewDescriptor | 'parse-error' | 'fragment'>,
): LinkedViewsResult {
  const views: ViewFact[] = [];
  const viewDataContainers: ViewDataContainerFact[] = [];
  const gaps: ScanGap[] = [];
  const unresolved: UnresolvedReference[] = [];

  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const linkedDescriptorPaths = new Set<string>();

  for (const view of controllerViews) {
    let merged: ViewFact = { ...view };
    if (view.descriptorPath && view.controllerFile) {
      const mod = moduleById.get(view.moduleId);
      const pkg =
        packageFromJavaFile(view.controllerFile) ||
        view.controllerFqn?.replace(/\.[^.]+$/, '') ||
        '';
      const candidates = mod
        ? resolveDescriptorCandidates(pkg, mod.directory, view.descriptorPath)
        : [];
      const discoveredView = mod
        ? new Set(mod.discoveredFiles.viewXmlFiles)
        : new Set<string>();
      const discoveredXml = mod
        ? new Set(mod.discoveredFiles.xmlResources)
        : new Set<string>();
      const resolved = pickExistingDescriptorPath(candidates, discoveredView, discoveredXml);

      if (resolved) {
        merged.descriptorFile = resolved;
        linkedDescriptorPaths.add(resolved);
        const parsed = parseByPath.get(resolved);
        if (parsed && parsed !== 'parse-error' && parsed !== 'fragment') {
          merged = applyDescriptorToView(merged, parsed);
          viewDataContainers.push(
            ...containersFromDescriptor(merged.viewId, resolved, parsed),
          );
        }
      } else {
        unresolved.push({
          kind: 'missing-resource',
          message: `View descriptor not found: ${view.descriptorPath}`,
          symbol: view.descriptorPath,
          fromPath: view.controllerFile,
          provenance: view.provenance,
        });
      }
    }
    views.push(merged);
  }

  for (const mod of modules) {
    for (const xmlPath of mod.discoveredFiles.viewXmlFiles) {
      if (linkedDescriptorPaths.has(xmlPath)) {
        continue;
      }
      const parsed = parseByPath.get(xmlPath);
      if (!parsed || parsed === 'parse-error' || parsed === 'fragment') {
        continue;
      }
      const syntheticViewId = `descriptor:${xmlPath}`;
      const orphan: ViewFact = {
        id: `view:${syntheticViewId}`,
        moduleId: mod.id,
        viewId: syntheticViewId,
        descriptorFile: xmlPath,
        orphanDescriptor: true,
        provenance: parsed.rootProvenance,
        descriptorProvenance: parsed.rootProvenance,
        descriptorTitle: parsed.title,
      };
      views.push(orphan);
      viewDataContainers.push(
        ...containersFromDescriptor(syntheticViewId, xmlPath, parsed),
      );
      linkedDescriptorPaths.add(xmlPath);
    }
  }

  return { views, viewDataContainers, gaps, unresolved };
}

function applyDescriptorToView(view: ViewFact, parsed: ParsedViewDescriptor): ViewFact {
  return {
    ...view,
    descriptorProvenance: parsed.rootProvenance,
    descriptorTitle: parsed.title,
  };
}

function containersFromDescriptor(
  viewId: string,
  descriptorFile: string,
  parsed: ParsedViewDescriptor,
): ViewDataContainerFact[] {
  return parsed.containers.map((c) => ({
    id: `view-container:${viewId}:${c.containerId}`,
    viewId,
    containerId: c.containerId,
    containerKind: c.containerKind,
    entityClassFqn: c.entityClassFqn,
    collection: c.collection,
    property: c.property,
    fetchPlanName: c.fetchPlanName,
    descriptorFile,
    provenance: c.provenance,
  }));
}

export async function loadDescriptorParseCache(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
  readFile: (absPath: string) => Promise<string | null>,
): Promise<{
  parseByPath: Map<string, ParsedViewDescriptor | 'parse-error' | 'fragment'>;
  gaps: ScanGap[];
}> {
  const parseByPath = new Map<string, ParsedViewDescriptor | 'parse-error' | 'fragment'>();
  const gaps: ScanGap[] = [];
  const seen = new Set<string>();

  for (const mod of modules) {
    for (const rel of mod.discoveredFiles.viewXmlFiles) {
      if (seen.has(rel)) {
        continue;
      }
      seen.add(rel);
      const abs = path.join(workspaceRoot, rel);
      const text = await readFile(abs);
      if (text === null) {
        gaps.push({
          kind: 'unreadable-file',
          message: 'Could not read view descriptor XML',
          path: rel,
        });
        parseByPath.set(rel, 'parse-error');
        continue;
      }
      if (isFlowUiFragmentDescriptorXml(text)) {
        parseByPath.set(rel, 'fragment');
        continue;
      }
      const result = parseViewDescriptorXml(text, rel);
      if (!result.ok) {
        gaps.push(...result.gaps);
        parseByPath.set(rel, 'parse-error');
        continue;
      }
      parseByPath.set(rel, result.descriptor);
    }
  }

  return { parseByPath, gaps };
}