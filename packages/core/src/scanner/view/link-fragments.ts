import type { FragmentFact, GradleModuleInfo } from '../../model/index.js';
import {
  packageFromJavaFile,
  pickExistingDescriptorPath,
  resolveDescriptorCandidates,
} from './descriptor-path.js';

export function linkFragmentsFromDescriptors(
  fragments: FragmentFact[],
  modules: GradleModuleInfo[],
): FragmentFact[] {
  const viewXml = new Set<string>();
  const xmlResources = new Set<string>();
  const moduleById = new Map(modules.map((m) => [m.id, m]));

  for (const mod of modules) {
    for (const p of mod.discoveredFiles.viewXmlFiles) {
      viewXml.add(p);
    }
    for (const p of mod.discoveredFiles.xmlResources) {
      xmlResources.add(p);
    }
  }

  return fragments.map((f) => {
    if (f.descriptorPath && (viewXml.has(f.descriptorPath) || xmlResources.has(f.descriptorPath))) {
      return f;
    }
    const mod = moduleById.get(f.moduleId);
    if (!mod || !f.descriptorPath) {
      return f;
    }
    const pkg = packageFromJavaFile(f.controllerPath);
    const candidates = resolveDescriptorCandidates(pkg, mod.directory, f.descriptorPath);
    const resolved = pickExistingDescriptorPath(candidates, viewXml, xmlResources);
    if (!resolved) {
      return f;
    }
    return { ...f, descriptorPath: resolved };
  });
}