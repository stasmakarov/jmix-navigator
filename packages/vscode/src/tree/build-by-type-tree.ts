import type { ProjectScanResult } from '@jmix-navigator/core';

import { buildProjectIndexes } from './indexes.js';
import type { TreeModel, TreeNode } from './types.js';
import { noneChild, pushChild, ROOT_ID, section } from './tree-helpers.js';
import {
  buildDiagnosticsSubtree,
  buildEntitySubtreeUnderParent,
  buildEnumSubtree,
  buildLiquibaseSection,
  buildMenuSection,
  buildMessagesSection,
  buildProjectPropertiesSubtree,
  buildProjectRootNode,
  buildRoleSubtree,
  buildViewSubtree,
} from './tree-subtrees.js';

export function buildByTypeTree(result: ProjectScanResult): TreeModel {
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

  const entitiesSection = section('section:entities', 'Entities', 'database');
  entitiesSection.description = String(result.entities.length);
  pushChild(childrenByParentId, ROOT_ID, entitiesSection);

  const viewsSection = section('section:views', 'Views', 'browser');
  viewsSection.description = String(result.views.length);
  pushChild(childrenByParentId, ROOT_ID, viewsSection);

  const enumsSection = section('section:enums', 'Enums', 'symbol-enum');
  enumsSection.description = String(result.enums.length);
  pushChild(childrenByParentId, ROOT_ID, enumsSection);

  const rolesSection = section('section:roles', 'Roles', 'shield');
  rolesSection.description = String(result.roles.length);
  pushChild(childrenByParentId, ROOT_ID, rolesSection);

  const liquibaseSection = section('section:liquibase', 'Liquibase', 'database');
  liquibaseSection.description = String(result.liquibaseChangesets.length);
  pushChild(childrenByParentId, ROOT_ID, liquibaseSection);

  const messagesSection = section('section:messages', 'Messages', 'comment');
  messagesSection.description = String(result.messageBundles.length);
  pushChild(childrenByParentId, ROOT_ID, messagesSection);

  const menuSection = section('section:menu', 'Menu', 'list-tree');
  menuSection.description = String(result.menuItems.length);
  pushChild(childrenByParentId, ROOT_ID, menuSection);

  const sortedEntities = [...result.entities].sort((a, b) => a.fqn.localeCompare(b.fqn));
  for (const entity of sortedEntities) {
    buildEntitySubtreeUnderParent(
      entity,
      indexes,
      childrenByParentId,
      entitiesSection.id,
      idPrefix,
      true,
    );
  }
  if (sortedEntities.length === 0) {
    pushChild(childrenByParentId, entitiesSection.id, noneChild(entitiesSection.id, 'empty'));
  }

  const sortedViews = [...result.views].sort((a, b) => a.viewId.localeCompare(b.viewId));
  for (const view of sortedViews) {
    buildViewSubtree(view, indexes, childrenByParentId, viewsSection.id, idPrefix);
  }
  if (sortedViews.length === 0) {
    pushChild(childrenByParentId, viewsSection.id, noneChild(viewsSection.id, 'empty'));
  }

  const sortedEnums = [...result.enums].sort((a, b) => a.fqn.localeCompare(b.fqn));
  for (const en of sortedEnums) {
    buildEnumSubtree(en, result, indexes, childrenByParentId, enumsSection.id);
  }
  if (sortedEnums.length === 0) {
    pushChild(childrenByParentId, enumsSection.id, noneChild(enumsSection.id, 'empty'));
  }

  const resourceRoles = result.roles
    .filter((r) => r.roleKind === 'resource')
    .sort((a, b) => (a.code ?? a.fqn).localeCompare(b.code ?? b.fqn));
  const rowRoles = result.roles
    .filter((r) => r.roleKind === 'row-level')
    .sort((a, b) => (a.code ?? a.fqn).localeCompare(b.code ?? b.fqn));

  if (resourceRoles.length > 0) {
    const resSec = section('section:roles:resource', 'Resource roles', 'shield');
    resSec.description = String(resourceRoles.length);
    pushChild(childrenByParentId, rolesSection.id, resSec);
    for (const role of resourceRoles) {
      buildRoleSubtree(role, result, childrenByParentId, resSec.id, idPrefix);
    }
  }
  if (rowRoles.length > 0) {
    const rowSec = section('section:roles:row', 'Row-level roles', 'lock');
    rowSec.description = String(rowRoles.length);
    pushChild(childrenByParentId, rolesSection.id, rowSec);
    for (const role of rowRoles) {
      buildRoleSubtree(role, result, childrenByParentId, rowSec.id, idPrefix);
    }
  }
  if (result.roles.length === 0) {
    pushChild(childrenByParentId, rolesSection.id, noneChild(rolesSection.id, 'empty'));
  }

  buildLiquibaseSection(result, childrenByParentId, liquibaseSection.id);
  if (result.liquibaseChangelogs.length === 0) {
    pushChild(childrenByParentId, liquibaseSection.id, noneChild(liquibaseSection.id, 'empty'));
  }

  buildMessagesSection(result, childrenByParentId, messagesSection.id);
  if (result.messageBundles.length === 0) {
    pushChild(childrenByParentId, messagesSection.id, noneChild(messagesSection.id, 'empty'));
  }

  buildMenuSection(result, childrenByParentId, menuSection.id, undefined, idPrefix);
  if (result.menus.length === 0) {
    pushChild(childrenByParentId, menuSection.id, noneChild(menuSection.id, 'empty'));
  }

  buildDiagnosticsSubtree(result, childrenByParentId, ROOT_ID, { includeScanIssues: true });

  return { roots, childrenByParentId };
}