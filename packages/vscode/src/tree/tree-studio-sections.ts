import type {
  AddOnFact,
  DataStoreFact,
  FragmentFact,
  ProjectFileFact,
  ProjectScanResult,
} from '@jmix-navigator/core';

import type { ProjectIndexes } from './indexes.js';
import { moduleTag } from './indexes.js';
import type { TreeNode } from './types.js';
import { loc, noneChild, pushChild, section } from './tree-helpers.js';
import { buildLiquibaseSection, buildRoleSubtree, buildViewSubtree } from './tree-subtrees.js';

function fileBaseName(repoPath: string): string {
  const posix = repoPath.replace(/\\/g, '/');
  return posix.split('/').pop() ?? posix;
}

export function buildBuildScriptsSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:build-scripts', 'Build Scripts', 'tasklist');
  sec.description = String(result.buildScripts.length);
  pushChild(childrenByParentId, parentId, sec);

  for (const file of [...result.buildScripts].sort((a, b) => a.path.localeCompare(b.path))) {
    pushChild(childrenByParentId, sec.id, projectFileNode(file));
  }
  if (result.buildScripts.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

export function buildConfigurationSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:configuration', 'Configuration', 'settings');
  sec.description = String(result.configurationFiles.length);
  pushChild(childrenByParentId, parentId, sec);

  for (const file of [...result.configurationFiles].sort((a, b) => a.path.localeCompare(b.path))) {
    pushChild(childrenByParentId, sec.id, projectFileNode(file));
  }
  if (result.configurationFiles.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

function projectFileNode(file: ProjectFileFact): TreeNode {
  return {
    id: `tree:projectFile:${file.id}`,
    kind: 'projectFile',
    label: fileBaseName(file.path),
    tooltip: file.path,
    iconId: 'file',
    location: loc(file.path, file.provenance.line),
  };
}

export function buildAddOnsSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const addOns = result.projectProperties?.addOns ?? [];
  const sec = section('section:addons', 'Add-ons', 'extensions');
  sec.description = String(addOns.length);
  pushChild(childrenByParentId, parentId, sec);

  const sorted = [...addOns].sort((a, b) => a.displayName.localeCompare(b.displayName));
  for (const addOn of sorted) {
    buildAddOnNode(addOn, childrenByParentId, sec.id);
  }
  if (addOns.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

function buildAddOnNode(
  addOn: AddOnFact,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const variants = [...new Set(addOn.artifacts.map((a) => a.variant))].sort().join(', ');
  const tooltip = addOn.artifacts
    .map(
      (a) =>
        `${a.coordinate} (${a.provenance.file}:${a.provenance.line})`,
    )
    .join('\n');

  if (addOn.artifacts.length <= 1) {
    const artifact = addOn.artifacts[0];
    pushChild(childrenByParentId, parentId, {
      id: `tree:addon:${addOn.id}`,
      kind: 'addOn',
      label: addOn.displayName,
      description: variants || undefined,
      tooltip,
      iconId: 'extensions',
      location: artifact ? loc(artifact.provenance.file, artifact.provenance.line) : undefined,
    });
    return;
  }

  const node: TreeNode = {
    id: `tree:addon:${addOn.id}`,
    kind: 'addOn',
    label: addOn.displayName,
    description: variants,
    tooltip,
    iconId: 'extensions',
  };
  pushChild(childrenByParentId, parentId, node);
  for (const artifact of [...addOn.artifacts].sort((a, b) =>
    a.coordinate.localeCompare(b.coordinate),
  )) {
    pushChild(childrenByParentId, node.id, {
      id: `tree:addon-artifact:${addOn.id}:${artifact.coordinate}`,
      kind: 'projectFile',
      label: artifact.coordinate,
      description: artifact.variant,
      iconId: 'package',
      location: loc(artifact.provenance.file, artifact.provenance.line),
    });
  }
}

export function buildDataStoresSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:data-stores', 'Data Stores', 'database');
  sec.description = String(result.dataStores.length);
  pushChild(childrenByParentId, parentId, sec);

  const sorted = [...result.dataStores].sort((a, b) => {
    if (a.name === 'main') {
      return -1;
    }
    if (b.name === 'main') {
      return 1;
    }
    return a.displayName.localeCompare(b.displayName);
  });

  for (const store of sorted) {
    buildDataStoreNode(store, result, childrenByParentId, sec.id);
  }
  if (result.dataStores.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

function buildDataStoreNode(
  store: DataStoreFact,
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const storeNode: TreeNode = {
    id: `tree:dataStore:${store.id}`,
    kind: 'section',
    label: store.displayName,
    iconId: 'database',
    location: loc(store.provenance.file, store.provenance.line),
  };
  pushChild(childrenByParentId, parentId, storeNode);

  if (store.name === 'main' && store.liquibaseChangelogId) {
    const lbSec = section(`datastore:${store.id}:liquibase`, 'Liquibase', 'database');
    lbSec.description = String(result.liquibaseChangesets.length);
    pushChild(childrenByParentId, storeNode.id, lbSec);
    if (result.liquibaseChangelogs.length === 0) {
      pushChild(childrenByParentId, lbSec.id, noneChild(lbSec.id, 'empty'));
    } else {
      buildLiquibaseSection(result, childrenByParentId, lbSec.id);
    }
  }
}

export function buildDataRepositoriesSection(
  result: ProjectScanResult,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:data-model:data-repositories', 'Data Repositories', 'repo');
  sec.description = String(result.dataRepositories.length);
  pushChild(childrenByParentId, parentId, sec);

  for (const repo of [...result.dataRepositories].sort((a, b) => a.name.localeCompare(b.name))) {
    pushChild(childrenByParentId, sec.id, dataRepositoryNode(repo, indexes));
  }
  if (result.dataRepositories.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

export function dataRepositoryNode(
  repo: import('@jmix-navigator/core').DataRepositoryFact,
  indexes: ProjectIndexes,
): TreeNode {
  const tag = moduleTag(indexes, repo.moduleId);
  return {
    id: `tree:dataRepository:${repo.id}`,
    kind: 'dataRepository',
    label: repo.name,
    description: tag ?? repo.packageName,
    tooltip: repo.fqn,
    iconId: 'repo',
    location: loc(repo.provenance.file, repo.provenance.line),
  };
}

export function buildFragmentsSection(
  result: ProjectScanResult,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:ui:fragments', 'Fragments', 'library');
  sec.description = String(result.fragments.length);
  pushChild(childrenByParentId, parentId, sec);

  for (const fragment of [...result.fragments].sort((a, b) => a.name.localeCompare(b.name))) {
    buildFragmentNode(fragment, indexes, childrenByParentId, sec.id);
  }
  if (result.fragments.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

function buildFragmentNode(
  fragment: FragmentFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const tag = moduleTag(indexes, fragment.moduleId);
  const node: TreeNode = {
    id: `tree:fragment:${fragment.id}`,
    kind: 'fragment',
    label: fragment.name,
    description: tag,
    tooltip: fragment.fqn,
    iconId: 'library',
    location: loc(fragment.controllerPath, fragment.provenance.line),
  };
  pushChild(childrenByParentId, parentId, node);
  if (fragment.descriptorPath) {
    pushChild(childrenByParentId, node.id, {
      id: `fragment:${fragment.id}:descriptor`,
      kind: 'sourceFile',
      label: 'Descriptor XML',
      iconId: 'code',
      location: loc(fragment.descriptorPath, 1),
    });
  }
}

export function buildStylesSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:ui:styles', 'Styles', 'symbol-color');
  sec.description = String(result.styleFiles.length);
  pushChild(childrenByParentId, parentId, sec);

  const byGroup = new Map<string, ProjectFileFact[]>();
  const ungrouped: ProjectFileFact[] = [];
  for (const file of result.styleFiles) {
    if (file.group) {
      const list = byGroup.get(file.group) ?? [];
      list.push(file);
      byGroup.set(file.group, list);
    } else {
      ungrouped.push(file);
    }
  }

  for (const group of [...byGroup.keys()].sort()) {
    const groupSec = section(`section:ui:styles:${group}`, group, 'folder');
    groupSec.description = String(byGroup.get(group)!.length);
    pushChild(childrenByParentId, sec.id, groupSec);
    for (const file of byGroup.get(group)!.sort((a, b) => a.path.localeCompare(b.path))) {
      pushChild(childrenByParentId, groupSec.id, projectFileNode(file));
    }
  }
  for (const file of ungrouped.sort((a, b) => a.path.localeCompare(b.path))) {
    pushChild(childrenByParentId, sec.id, projectFileNode(file));
  }
  if (result.styleFiles.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

export function buildBeansSection(
  result: ProjectScanResult,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:beans', 'Beans', 'symbol-class');
  sec.description = String(result.beans.length);
  pushChild(childrenByParentId, parentId, sec);

  for (const bean of [...result.beans].sort((a, b) => a.name.localeCompare(b.name))) {
    pushChild(childrenByParentId, sec.id, beanNode(bean, indexes));
  }
  if (result.beans.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

export function beanNode(
  bean: import('@jmix-navigator/core').BeanFact,
  indexes: ProjectIndexes,
): TreeNode {
  const tag = moduleTag(indexes, bean.moduleId);
  return {
    id: `tree:bean:${bean.id}`,
    kind: 'bean',
    label: bean.name,
    description: tag ?? bean.packageName,
    tooltip: bean.fqn,
    iconId: 'symbol-class',
    location: loc(bean.provenance.file, bean.provenance.line),
  };
}

export function buildViewsSection(
  result: ProjectScanResult,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
  idPrefix: string | undefined,
  viewFilter?: Set<string>,
): void {
  const views = viewFilter
    ? result.views.filter((v) => viewFilter.has(v.id))
    : result.views;
  const sec = section('section:ui:views', 'Views', 'browser');
  sec.description = String(views.length);
  pushChild(childrenByParentId, parentId, sec);

  for (const view of [...views].sort((a, b) => a.viewId.localeCompare(b.viewId))) {
    buildViewSubtree(view, indexes, childrenByParentId, sec.id, idPrefix);
  }
  if (views.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

function pathSegments(fullPath: string): string[] {
  return fullPath
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function normalizeBasePath(basePath?: string): string {
  if (!basePath?.trim()) {
    return '';
  }
  let path = basePath.trim();
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }
  path = path.replace(/\/+/g, '/');
  if (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return path;
}

/** Segments of the class-level `@RequestMapping` base path (empty when unset). */
function basePathSegments(basePath?: string): string[] {
  const normalized = normalizeBasePath(basePath);
  if (!normalized || normalized === '/') {
    return [];
  }
  return pathSegments(normalized);
}

function normalizeMethodPath(routePath: string): string {
  const trimmed = routePath.trim();
  if (!trimmed) {
    return '/';
  }
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withSlash.replace(/\/+/g, '/');
}

/**
 * Folder chain for the Endpoints tree and the method-level path shown on the leaf.
 * When the controller has no class-level base path, intermediate URL segments become folders.
 */
function routeFolderSegments(
  controllerBaseSegments: string[],
  methodPath: string,
): { folderSegments: string[]; leafMethodPath: string } {
  if (controllerBaseSegments.length > 0) {
    return { folderSegments: controllerBaseSegments, leafMethodPath: methodPath };
  }
  const normalized = normalizeMethodPath(methodPath);
  const segments = pathSegments(normalized);
  if (segments.length <= 1) {
    return { folderSegments: [], leafMethodPath: normalized };
  }
  const leafSegment = segments[segments.length - 1]!;
  return {
    folderSegments: segments.slice(0, -1),
    leafMethodPath: `/${leafSegment}`,
  };
}

interface RouteLeaf {
  httpMethod?: string;
  methodPath: string;
  returnType?: string;
  location: ReturnType<typeof loc>;
  id: string;
}

function httpSegmentNodeId(parentId: string, segment: string): string {
  return `${parentId}/http:${encodeURIComponent(segment)}`;
}

function ensureHttpSegmentChain(
  rootId: string,
  baseSegments: string[],
  childrenByParentId: Map<string, TreeNode[]>,
): string {
  let currentParent = rootId;
  for (const segment of baseSegments) {
    const nodeId = httpSegmentNodeId(currentParent, segment);
    const existing = (childrenByParentId.get(currentParent) ?? []).find((n) => n.id === nodeId);
    if (!existing) {
      const segNode = section(nodeId, `HTTP /${segment}`, 'globe');
      pushChild(childrenByParentId, currentParent, segNode);
    }
    currentParent = nodeId;
  }
  return currentParent;
}

function insertRouteIntoTree(
  endpointsSectionId: string,
  baseSegments: string[],
  leaf: RouteLeaf,
  childrenByParentId: Map<string, TreeNode[]>,
): void {
  const parentId = ensureHttpSegmentChain(endpointsSectionId, baseSegments, childrenByParentId);
  const method = leaf.httpMethod ?? 'HTTP';
  const path = normalizeMethodPath(leaf.methodPath);
  const label = `${method} ${path}`;
  const description = leaf.returnType ? `: ${leaf.returnType}` : undefined;

  pushChild(childrenByParentId, parentId, {
    id: leaf.id,
    kind: 'route',
    label,
    description,
    tooltip: `${label}${leaf.returnType ? ` → ${leaf.returnType}` : ''}`,
    iconId: 'globe',
    location: leaf.location,
  });
}

export function buildEndpointsSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  type RouteInsert = RouteLeaf & { baseSegments: string[]; sortKey: string };
  const routes: RouteInsert[] = [];
  for (const endpoint of result.endpoints) {
    const controllerBaseSegments = basePathSegments(endpoint.basePath);
    for (const route of endpoint.routes) {
      const { folderSegments, leafMethodPath } = routeFolderSegments(
        controllerBaseSegments,
        route.path,
      );
      const sortPath = normalizeMethodPath(leafMethodPath);
      routes.push({
        baseSegments: folderSegments,
        sortKey: `${folderSegments.join('/')}\0${route.httpMethod ?? ''}\0${sortPath}`,
        httpMethod: route.httpMethod,
        methodPath: leafMethodPath,
        returnType: route.returnType,
        location: loc(route.provenance.file, route.provenance.line),
        id: `tree:route:${endpoint.id}:${route.methodName}`,
      });
    }
  }

  const sec = section('section:endpoints', 'Endpoints', 'globe');
  sec.description = String(routes.length);
  pushChild(childrenByParentId, parentId, sec);

  if (routes.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
    return;
  }

  for (const item of [...routes].sort((a, b) => a.sortKey.localeCompare(b.sortKey))) {
    const { baseSegments, sortKey: _sortKey, ...leaf } = item;
    insertRouteIntoTree(sec.id, baseSegments, leaf, childrenByParentId);
  }
}

function isDockerDeploy(file: ProjectFileFact): boolean {
  const base = fileBaseName(file.path).toLowerCase();
  const posix = file.path.replace(/\\/g, '/').toLowerCase();
  return (
    base.startsWith('dockerfile') ||
    /^docker-compose.*\.ya?ml$/i.test(base) ||
    posix.includes('/docker/')
  );
}

function isServerDeploy(file: ProjectFileFact): boolean {
  const posix = file.path.replace(/\\/g, '/').toLowerCase();
  return (
    /(?:^|\/)deploy\//.test(posix) ||
    /(?:^|\/)k8s\//.test(posix) ||
    fileBaseName(file.path).toLowerCase().endsWith('.service')
  );
}

export function buildDeploymentSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
): void {
  const sec = section('section:deployment', 'Deployment', 'server-environment');
  sec.description = String(result.deploymentFiles.length);
  pushChild(childrenByParentId, parentId, sec);

  const docker: ProjectFileFact[] = [];
  const servers: ProjectFileFact[] = [];
  const other: ProjectFileFact[] = [];

  for (const file of result.deploymentFiles) {
    if (isDockerDeploy(file)) {
      docker.push(file);
    } else if (isServerDeploy(file)) {
      servers.push(file);
    } else {
      other.push(file);
    }
  }

  if (docker.length > 0) {
    const dSec = section('section:deployment:docker', 'Docker', 'vm');
    dSec.description = String(docker.length);
    pushChild(childrenByParentId, sec.id, dSec);
    for (const file of docker.sort((a, b) => a.path.localeCompare(b.path))) {
      pushChild(childrenByParentId, dSec.id, projectFileNode(file));
    }
  }

  if (servers.length > 0) {
    const sSec = section('section:deployment:servers', 'Servers', 'server');
    sSec.description = String(servers.length);
    pushChild(childrenByParentId, sec.id, sSec);
    for (const file of servers.sort((a, b) => a.path.localeCompare(b.path))) {
      pushChild(childrenByParentId, sSec.id, projectFileNode(file));
    }
  }

  for (const file of other.sort((a, b) => a.path.localeCompare(b.path))) {
    pushChild(childrenByParentId, sec.id, projectFileNode(file));
  }

  if (result.deploymentFiles.length === 0) {
    pushChild(childrenByParentId, sec.id, noneChild(sec.id, 'empty'));
  }
}

export function buildSecurityRolesSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentId: string,
  idPrefix: string | undefined,
): void {
  const rolesSection = section('section:security', 'Security', 'shield');
  rolesSection.description = String(result.roles.length);
  pushChild(childrenByParentId, parentId, rolesSection);

  const resourceRoles = result.roles
    .filter((r) => r.roleKind === 'resource')
    .sort((a, b) => (a.code ?? a.fqn).localeCompare(b.code ?? b.fqn));
  const rowRoles = result.roles
    .filter((r) => r.roleKind === 'row-level')
    .sort((a, b) => (a.code ?? a.fqn).localeCompare(b.code ?? b.fqn));

  if (resourceRoles.length > 0) {
    const resSec = section('section:security:resource', 'Resource', 'shield');
    resSec.description = String(resourceRoles.length);
    pushChild(childrenByParentId, rolesSection.id, resSec);
    for (const role of resourceRoles) {
      buildRoleSubtree(role, result, childrenByParentId, resSec.id, idPrefix);
    }
  }
  if (rowRoles.length > 0) {
    const rowSec = section('section:security:row', 'Row-level', 'lock');
    rowSec.description = String(rowRoles.length);
    pushChild(childrenByParentId, rolesSection.id, rowSec);
    for (const role of rowRoles) {
      buildRoleSubtree(role, result, childrenByParentId, rowSec.id, idPrefix);
    }
  }
  if (result.roles.length === 0) {
    pushChild(childrenByParentId, rolesSection.id, noneChild(rolesSection.id, 'empty'));
  }
}