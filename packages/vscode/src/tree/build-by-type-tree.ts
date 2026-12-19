import type { ProjectScanResult } from '@jmix-navigator/core';

import { buildSpringProfilesSection } from '../spring-config/build-profiles-tree.js';
import type { BuildTreeModelOptions } from './build-tree-model.js';

import { buildProjectIndexes } from './indexes.js';
import type { TreeModel, TreeNode } from './types.js';
import { noneChild, pushChild, ROOT_ID, section } from './tree-helpers.js';
import {
  buildDiagnosticsSubtree,
  buildEntitySubtreeUnderParent,
  buildEnumSubtree,
  buildMenuSection,
  buildMessagesSection,
  buildProjectPropertiesSubtree,
  buildProjectRootNode,
} from './tree-subtrees.js';
import {
  buildAddOnsSection,
  buildBeansSection,
  buildBuildScriptsSection,
  buildConfigurationSection,
  buildDataRepositoriesSection,
  buildDataStoresSection,
  buildDeploymentSection,
  buildEndpointsSection,
  buildFragmentsSection,
  buildSecurityRolesSection,
  buildStylesSection,
  buildViewsSection,
} from './tree-studio-sections.js';

export function buildByTypeTree(
  result: ProjectScanResult,
  options: BuildTreeModelOptions = {},
): TreeModel {
  const childrenByParentId = new Map<string, TreeNode[]>();
  const roots: TreeNode[] = [];

  if (!result.jmix.isJmixProject) {
    roots.push({
      id: 'jmix:not-jmix',
      kind: 'message',
      label: 'Not a Jmix project (no io.jmix Gradle plugin detected)',
    });
    return { roots, childrenByParentId };
  }

  const indexes = buildProjectIndexes(result);
  const idPrefix = result.projectProperties?.entityViewPrefix;

  roots.push(buildProjectRootNode(result));
  buildProjectPropertiesSubtree(result, childrenByParentId);

  buildBuildScriptsSection(result, childrenByParentId, ROOT_ID);
  buildConfigurationSection(result, childrenByParentId, ROOT_ID);
  buildSpringProfilesSection(options.springConfigIndex, childrenByParentId, ROOT_ID);
  buildAddOnsSection(result, childrenByParentId, ROOT_ID);
  buildDataStoresSection(result, childrenByParentId, ROOT_ID);

  const dataModelSection = section('section:data-model', 'Data Model', 'database');
  pushChild(childrenByParentId, ROOT_ID, dataModelSection);

  const entitiesSection = section('section:data-model:entities', 'Entities', 'database');
  entitiesSection.description = String(result.entities.length);
  pushChild(childrenByParentId, dataModelSection.id, entitiesSection);

  const enumsSection = section('section:data-model:enums', 'Enumerations', 'symbol-enum');
  enumsSection.description = String(result.enums.length);
  pushChild(childrenByParentId, dataModelSection.id, enumsSection);

  buildDataRepositoriesSection(result, indexes, childrenByParentId, dataModelSection.id);

  const uiSection = section('section:user-interface', 'User Interface', 'browser');
  pushChild(childrenByParentId, ROOT_ID, uiSection);

  buildViewsSection(result, indexes, childrenByParentId, uiSection.id, idPrefix);
  buildFragmentsSection(result, indexes, childrenByParentId, uiSection.id);
  buildStylesSection(result, childrenByParentId, uiSection.id);

  const messagesSection = section('section:ui:messages', 'Message Bundle', 'comment');
  messagesSection.contextValue = 'jmixMessagesSection';
  messagesSection.description = String(result.messageBundles.length);
  pushChild(childrenByParentId, uiSection.id, messagesSection);
  buildMessagesSection(result, childrenByParentId, messagesSection.id);
  if (result.messageBundles.length === 0) {
    pushChild(childrenByParentId, messagesSection.id, noneChild(messagesSection.id, 'empty'));
  }

  const menuSection = section('section:ui:menu', 'Main Menu', 'list-tree');
  menuSection.description = String(result.menuItems.length);
  pushChild(childrenByParentId, uiSection.id, menuSection);
  buildMenuSection(result, childrenByParentId, menuSection.id, undefined, idPrefix);
  if (result.menus.length === 0) {
    pushChild(childrenByParentId, menuSection.id, noneChild(menuSection.id, 'empty'));
  }

  buildBeansSection(result, indexes, childrenByParentId, ROOT_ID);
  buildSecurityRolesSection(result, childrenByParentId, ROOT_ID, idPrefix);
  buildEndpointsSection(result, childrenByParentId, ROOT_ID);
  buildDeploymentSection(result, childrenByParentId, ROOT_ID);

  const sortedEntities = [...result.entities].sort((a, b) => a.fqn.localeCompare(b.fqn));
  for (const entity of sortedEntities) {
    buildEntitySubtreeUnderParent(
      entity,
      indexes,
      childrenByParentId,
      entitiesSection.id,
      idPrefix,
      { includeViews: true, includeReposAndBeans: true },
    );
  }
  if (sortedEntities.length === 0) {
    pushChild(childrenByParentId, entitiesSection.id, noneChild(entitiesSection.id, 'empty'));
  }

  const sortedEnums = [...result.enums].sort((a, b) => a.fqn.localeCompare(b.fqn));
  for (const en of sortedEnums) {
    buildEnumSubtree(en, result, indexes, childrenByParentId, enumsSection.id);
  }
  if (sortedEnums.length === 0) {
    pushChild(childrenByParentId, enumsSection.id, noneChild(enumsSection.id, 'empty'));
  }

  buildDiagnosticsSubtree(result, childrenByParentId, ROOT_ID, { includeScanIssues: true });

  return { roots, childrenByParentId };
}