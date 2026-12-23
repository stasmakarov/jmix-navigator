import { normalizeBuildDir } from '../modules/module-paths.js';
import type { ModuleMapResult } from '../modules/types.js';
import type { ProjectScanResult } from '../model/index.js';
import { packageMatchesGlob } from './package-glob.js';
import type {
  ArchConfig,
  OwnershipAmbiguity,
  OwnershipAssignment,
  OwnershipIndex,
  OwnershipNodeKind,
  OwnershipNodeRef,
} from './types.js';

function gradleToArchModule(
  gradleModuleId: string,
  archConfig: ArchConfig,
  moduleMap: ModuleMapResult,
): string | undefined {
  const mod = moduleMap.modules.find((m) => m.id === gradleModuleId);
  if (!mod) {
    return undefined;
  }
  const dir = normalizeBuildDir(mod.directory);
  const matches: string[] = [];
  for (const [archId, entry] of Object.entries(archConfig.modules)) {
    if (normalizeBuildDir(entry.root) === dir) {
      matches.push(archId);
    }
  }
  if (matches.length === 1) {
    return matches[0];
  }
  return undefined;
}

function isCommonPackage(packageName?: string): boolean {
  if (!packageName) {
    return false;
  }
  const parts = packageName.split('.');
  return parts.includes('common');
}

function contextsForNode(
  archModuleId: string | undefined,
  packageName: string | undefined,
  archConfig: ArchConfig,
): string[] {
  const matches: string[] = [];
  for (const [contextId, ctx] of Object.entries(archConfig.contexts)) {
    const hasModules = Boolean(ctx.modules?.length);
    const hasPackages = Boolean(ctx.packages?.length);
    if (!hasModules && !hasPackages) {
      continue;
    }

    const moduleOk =
      !hasModules || (archModuleId !== undefined && ctx.modules!.includes(archModuleId));
    if (!moduleOk) {
      continue;
    }

    if (hasPackages) {
      if (!packageName) {
        continue;
      }
      let packageOk = false;
      for (const glob of ctx.packages!) {
        if (packageMatchesGlob(packageName, glob)) {
          packageOk = true;
          break;
        }
      }
      if (!packageOk) {
        continue;
      }
    }

    matches.push(contextId);
  }
  return [...new Set(matches)];
}

function collectNodes(model: ProjectScanResult): OwnershipNodeRef[] {
  const nodes: OwnershipNodeRef[] = [];

  const push = (
    nodeId: string,
    kind: OwnershipNodeKind,
    gradleModuleId: string,
    path?: string,
    packageName?: string,
  ) => {
    nodes.push({ nodeId, kind, gradleModuleId, path, packageName });
  };

  for (const e of model.entities) {
    push(e.id, 'entity', e.moduleId, e.javaFile, e.package);
  }
  for (const v of model.views) {
    push(
      v.id,
      'view',
      v.moduleId,
      v.controllerFile ?? v.descriptorFile,
      v.controllerFqn?.split('.').slice(0, -1).join('.'),
    );
  }
  for (const b of model.beans) {
    push(b.id, 'bean', b.moduleId, b.provenance.file, b.packageName);
  }
  for (const r of model.roles) {
    push(r.id, 'role', r.moduleId, r.javaFile, r.fqn.split('.').slice(0, -1).join('.'));
  }
  for (const e of model.enums) {
    push(e.id, 'enum', e.moduleId, e.javaFile, e.fqn.split('.').slice(0, -1).join('.'));
  }
  for (const c of model.liquibaseChangelogs) {
    push(c.id, 'liquibase-changelog', c.moduleId, c.file);
  }
  for (const c of model.liquibaseChangesets) {
    push(c.id, 'liquibase-changeset', c.moduleId, c.file);
  }
  for (const b of model.messageBundles) {
    push(b.id, 'message-bundle', b.moduleId, b.file, b.packagePrefix);
  }
  for (const m of model.messageEntries) {
    push(m.id, 'message-entry', m.moduleId, m.file, m.packagePrefix);
  }
  for (const m of model.menus) {
    push(m.id, 'menu', m.moduleId, m.file);
  }
  const menuModuleById = new Map(model.menus.map((menu) => [menu.id, menu.moduleId]));
  for (const m of model.menuItems) {
    const moduleId = menuModuleById.get(m.menuConfigId);
    if (moduleId) {
      push(m.id, 'menu-item', moduleId, m.provenance.file);
    }
  }
  for (const files of [
    model.buildScripts,
    model.configurationFiles,
    model.styleFiles,
    model.deploymentFiles,
  ]) {
    for (const f of files) {
      push(f.id, 'project-file', f.moduleId, f.path);
    }
  }
  for (const d of model.dataRepositories) {
    push(d.id, 'data-repository', d.moduleId, undefined, d.packageName);
  }
  for (const f of model.fragments) {
    push(f.id, 'fragment', f.moduleId, f.controllerPath, f.fqn.split('.').slice(0, -1).join('.'));
  }

  return nodes;
}

export function buildOwnershipIndex(
  model: ProjectScanResult,
  moduleMap: ModuleMapResult,
  archConfig: ArchConfig,
): OwnershipIndex {
  const moduleOwner: Record<string, string> = {};
  const contextOwner: Record<string, string> = {};
  const ambiguous: OwnershipAmbiguity[] = [];
  const unassigned: OwnershipNodeRef[] = [];
  const common: OwnershipNodeRef[] = [];
  const assignments: OwnershipAssignment[] = [];

  for (const node of collectNodes(model)) {
    const archModuleId = gradleToArchModule(node.gradleModuleId, archConfig, moduleMap);
    if (archModuleId) {
      moduleOwner[node.nodeId] = archModuleId;
    }

    if (isCommonPackage(node.packageName)) {
      common.push(node);
    }

    const matchedContexts = contextsForNode(archModuleId, node.packageName, archConfig);

    if (matchedContexts.length === 0) {
      if (!archModuleId) {
        unassigned.push(node);
      }
      assignments.push({ node, archModuleId, contextId: undefined });
      continue;
    }

    if (matchedContexts.length > 1) {
      ambiguous.push({
        node,
        contextIds: matchedContexts,
        message: `Node matches multiple contexts: ${matchedContexts.join(', ')}`,
      });
      assignments.push({ node, archModuleId, contextId: undefined });
      continue;
    }

    const contextId = matchedContexts[0]!;
    contextOwner[node.nodeId] = contextId;
    assignments.push({ node, archModuleId, contextId });
  }

  return {
    moduleOwner,
    contextOwner,
    ambiguous,
    unassigned,
    common,
    assignments,
  };
}