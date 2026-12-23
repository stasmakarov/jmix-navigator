import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  roleNodeId,
  runRoleMenuChecks,
  scanProject,
  type ProjectScanResult,
} from '../src/index.js';
import { extractJavaFileFacts } from '../src/scanner/java/extract-file-facts.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const E2E_ROOT = path.join(FIXTURES, 'jmix-composite-e2e');

function withoutWildcardRoles(scan: ProjectScanResult): ProjectScanResult {
  const wildcard = scan.roles.find((r) => r.code === 'wildcard-pack');
  if (!wildcard) {
    return scan;
  }
  return {
    ...scan,
    roles: scan.roles.filter((r) => r.id !== wildcard.id),
    roleViewPolicies: scan.roleViewPolicies.filter((p) => p.roleId !== wildcard.id),
    roleMenuPolicies: scan.roleMenuPolicies.filter((p) => p.roleId !== wildcard.id),
    roleEntityPolicies: scan.roleEntityPolicies.filter((p) => p.roleId !== wildcard.id),
  };
}

function assertNoAbsolutePaths(value: unknown, seen = new Set<unknown>()): void {
  if (value === null || value === undefined) {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  if (typeof value === 'string') {
    expect(path.isAbsolute(value)).toBe(false);
    return;
  }
  if (Array.isArray(value)) {
    seen.add(value);
    for (const item of value) {
      assertNoAbsolutePaths(item, seen);
    }
    return;
  }
  if (typeof value === 'object') {
    seen.add(value);
    for (const v of Object.values(value as Record<string, unknown>)) {
      assertNoAbsolutePaths(v, seen);
    }
  }
}

describe('runRoleMenuChecks', () => {
  it('flags missing policies and menu items; honors explicit, inherited, and wildcard grants and exclusions', async () => {
    const scan = withoutWildcardRoles(await scanProject(E2E_ROOT));
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-menu-checks-'));

    const orphanSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("orphan-list")
@ViewController("Orphan.list")
public class OrphanListView extends StandardListView<Object> {}
`;
    const securedSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("secured-list")
@ViewController("Secured.list")
public class SecuredListView extends StandardListView<Object> {}
`;
    const inheritedSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("inherited-list")
@ViewController("Inherited.list")
public class InheritedListView extends StandardListView<Object> {}
`;
    const dialogSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.DialogMode;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("dialog-list")
@ViewController("Dialog.list")
@DialogMode(width = "40em")
public class DialogListView extends StandardListView<Object> {}
`;
    const publicSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.AnonymousAllowed;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("public-list")
@ViewController("Public.list")
@AnonymousAllowed
public class AnonymousListView extends StandardListView<Object> {}
`;
    const loginSource = `
package com.check.view;
import io.jmix.flowui.view.ViewController;
@ViewController("LoginView")
public class LoginView {}
`;

    const orphanPath = 'src/main/java/com/check/view/OrphanListView.java';
    const securedPath = 'src/main/java/com/check/view/SecuredListView.java';
    const inheritedPath = 'src/main/java/com/check/view/InheritedListView.java';
    const dialogPath = 'src/main/java/com/check/view/DialogListView.java';
    const publicPath = 'src/main/java/com/check/view/AnonymousListView.java';
    const loginPath = 'src/main/java/com/check/view/LoginView.java';

    for (const [rel, body] of [
      [orphanPath, orphanSource],
      [securedPath, securedSource],
      [inheritedPath, inheritedSource],
      [dialogPath, dialogSource],
      [publicPath, publicSource],
      [loginPath, loginSource],
    ] as const) {
      const abs = path.join(dir, rel);
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, body);
    }

    mkdirSync(path.join(dir, 'src/main/java/com/check/security'), { recursive: true });
    writeFileSync(
      path.join(dir, 'src/main/java/com/check/security/SecuredOnlyRole.java'),
      `
package com.check.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.ViewPolicy;
@ResourceRole(code = "secured-only", scope = "UI")
@ViewPolicy(viewIds = "Secured.list")
public interface SecuredOnlyRole {}
`,
    );
    writeFileSync(
      path.join(dir, 'src/main/java/com/check/security/MenuBaseRole.java'),
      `
package com.check.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.ViewPolicy;
@ResourceRole(code = "menu-base", scope = "UI")
@ViewPolicy(viewIds = "Inherited.list")
public interface MenuBaseRole {}
`,
    );
    writeFileSync(
      path.join(dir, 'src/main/java/com/check/security/MenuDerivedRole.java'),
      `
package com.check.security;
import io.jmix.security.role.annotation.ResourceRole;
@ResourceRole(code = "menu-derived", scope = "UI")
public interface MenuDerivedRole extends MenuBaseRole {}
`,
    );

    mkdirSync(path.join(dir, 'src/main/resources'), { recursive: true });
    writeFileSync(
      path.join(dir, 'src/main/resources/menu.xml'),
      `<?xml version="1.0" encoding="UTF-8"?>
<menu-config xmlns="http://jmix.io/schema/ui/menu">
  <item id="inherited-item" view="Inherited.list" title="Inherited"/>
  <item id="secured-item" view="Secured.list" title="Secured"/>
</menu-config>`,
    );

    const orphanFacts = extractJavaFileFacts(orphanSource, orphanPath, 'module:check');
    const securedFacts = extractJavaFileFacts(securedSource, securedPath, 'module:check');
    const inheritedFacts = extractJavaFileFacts(inheritedSource, inheritedPath, 'module:check');
    const dialogFacts = extractJavaFileFacts(dialogSource, dialogPath, 'module:check');
    const publicFacts = extractJavaFileFacts(publicSource, publicPath, 'module:check');
    const loginFacts = extractJavaFileFacts(loginSource, loginPath, 'module:check');
    const policyRoleFacts = extractJavaFileFacts(
      readFileSync(path.join(dir, 'src/main/java/com/check/security/SecuredOnlyRole.java'), 'utf8'),
      'src/main/java/com/check/security/SecuredOnlyRole.java',
      'module:check',
    );
    const baseRoleFacts = extractJavaFileFacts(
      readFileSync(path.join(dir, 'src/main/java/com/check/security/MenuBaseRole.java'), 'utf8'),
      'src/main/java/com/check/security/MenuBaseRole.java',
      'module:check',
    );
    const derivedRoleFacts = extractJavaFileFacts(
      readFileSync(path.join(dir, 'src/main/java/com/check/security/MenuDerivedRole.java'), 'utf8'),
      'src/main/java/com/check/security/MenuDerivedRole.java',
      'module:check',
    );

    const securedRole = {
      ...policyRoleFacts.roles[0]!,
      id: roleNodeId(policyRoleFacts.roles[0]!.fqn),
      javaFile: 'src/main/java/com/check/security/SecuredOnlyRole.java',
    };
    const baseRole = {
      ...baseRoleFacts.roles[0]!,
      id: roleNodeId(baseRoleFacts.roles[0]!.fqn),
      javaFile: 'src/main/java/com/check/security/MenuBaseRole.java',
    };
    const derivedRole = {
      ...derivedRoleFacts.roles[0]!,
      id: roleNodeId(derivedRoleFacts.roles[0]!.fqn),
      javaFile: 'src/main/java/com/check/security/MenuDerivedRole.java',
    };
    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      views: [
        ...scan.views,
        ...orphanFacts.views,
        ...securedFacts.views,
        ...inheritedFacts.views,
        ...dialogFacts.views,
        ...publicFacts.views,
        ...loginFacts.views,
      ],
      roles: [...scan.roles, securedRole, baseRole, derivedRole],
      roleViewPolicies: [
        ...scan.roleViewPolicies,
        ...policyRoleFacts.roleViewPolicies.map((p) => ({ ...p, roleId: securedRole.id })),
        ...baseRoleFacts.roleViewPolicies.map((p) => ({ ...p, roleId: baseRole.id })),
      ],
      menuItems: [
        ...scan.menuItems.filter(
          (item) => item.itemId !== 'broken-menu-view' && (item.resolvedViewId ?? !item.viewId),
        ),
        {
          id: 'menu:check:item:inherited',
          menuConfigId: 'menu:check',
          menuItemKind: 'item',
          itemId: 'inherited-item',
          orderIndex: 0,
          viewId: 'Inherited.list',
          resolvedViewId: 'Inherited.list',
          provenance: { file: 'src/main/resources/menu.xml', line: 3, confidence: 'explicit' },
        },
        {
          id: 'menu:check:item:secured',
          menuConfigId: 'menu:check',
          menuItemKind: 'item',
          itemId: 'secured-item',
          orderIndex: 1,
          viewId: 'Secured.list',
          resolvedViewId: 'Secured.list',
          provenance: { file: 'src/main/resources/menu.xml', line: 4, confidence: 'explicit' },
        },
      ],
      modules: scan.modules.map((m, i) =>
        i === 0
          ? {
              ...m,
              discoveredFiles: {
                ...m.discoveredFiles,
                menuXmlFiles: [...m.discoveredFiles.menuXmlFiles, 'src/main/resources/menu.xml'],
              },
            }
          : m,
      ),
    };

    const findings = runRoleMenuChecks(merged, { workspaceRoot: dir });
    assertNoAbsolutePaths(findings);

    expect(
      findings.find((f) => f.kind === 'view-missing-role-policy' && f.viewId === 'Orphan.list')?.status,
    ).toBe('violation');
    expect(
      findings.some((f) => f.kind === 'view-missing-role-policy' && f.viewId === 'Secured.list'),
    ).toBe(false);
    expect(
      findings.some((f) => f.kind === 'view-missing-role-policy' && f.viewId === 'Inherited.list'),
    ).toBe(false);
    expect(
      findings.find((f) => f.kind === 'view-missing-menu-item' && f.viewId === 'Orphan.list')?.status,
    ).toBe('violation');
    expect(
      findings.some((f) => f.kind === 'view-missing-menu-item' && f.viewId === 'Ticket.detail'),
    ).toBe(false);
    expect(
      findings.find((f) => f.kind === 'view-missing-menu-item' && f.viewId === 'Dialog.list')?.status,
    ).toBe('violation');
    expect(
      findings.some((f) => f.kind === 'view-missing-role-policy' && f.viewId === 'Public.list'),
    ).toBe(false);
    expect(findings.some((f) => f.viewId === 'LoginView')).toBe(false);

    rmSync(dir, { recursive: true, force: true });
  });

  it('accepts SecurityScope.UI for UI view grants and excludes SecurityScope.API roles', async () => {
    const scan = withoutWildcardRoles(await scanProject(E2E_ROOT));
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-menu-scope-'));
    const uiRoleSource = `
package com.scope.test;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.ViewPolicy;
@ResourceRole(code = "ui-scoped", scope = "SecurityScope.UI")
@ViewPolicy(viewIds = "ScopeUi.list")
public interface UiScopedRole {}
`;
    const apiRoleSource = `
package com.scope.test;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.ViewPolicy;
@ResourceRole(code = "api-scoped", scope = "SecurityScope.API")
@ViewPolicy(viewIds = "ScopeApi.list")
public interface ApiScopedRole {}
`;
    const uiViewSource = `
package com.scope.test.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.DialogMode;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("scope-ui")
@ViewController("ScopeUi.list")
@DialogMode(width = "50em")
public class ScopeUiListView extends StandardListView<Object> {}
`;
    const apiViewSource = `
package com.scope.test.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("scope-api")
@ViewController("ScopeApi.list")
public class ScopeApiListView extends StandardListView<Object> {}
`;

    const uiRoleFacts = extractJavaFileFacts(
      uiRoleSource,
      'src/main/java/com/scope/test/UiScopedRole.java',
      'module:scope',
    );
    const apiRoleFacts = extractJavaFileFacts(
      apiRoleSource,
      'src/main/java/com/scope/test/ApiScopedRole.java',
      'module:scope',
    );
    const uiViewFacts = extractJavaFileFacts(
      uiViewSource,
      'src/main/java/com/scope/test/view/ScopeUiListView.java',
      'module:scope',
    );
    const apiViewFacts = extractJavaFileFacts(
      apiViewSource,
      'src/main/java/com/scope/test/view/ScopeApiListView.java',
      'module:scope',
    );

    const uiRole = {
      ...uiRoleFacts.roles[0]!,
      id: roleNodeId(uiRoleFacts.roles[0]!.fqn),
      javaFile: 'src/main/java/com/scope/test/UiScopedRole.java',
      scope: 'SecurityScope.UI',
    };
    const apiRole = {
      ...apiRoleFacts.roles[0]!,
      id: roleNodeId(apiRoleFacts.roles[0]!.fqn),
      javaFile: 'src/main/java/com/scope/test/ApiScopedRole.java',
      scope: 'SecurityScope.API',
    };

    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      views: [...scan.views, ...uiViewFacts.views, ...apiViewFacts.views],
      roles: [...scan.roles, uiRole, apiRole],
      roleViewPolicies: [
        ...scan.roleViewPolicies,
        ...uiRoleFacts.roleViewPolicies.map((p) => ({ ...p, roleId: uiRole.id })),
        ...apiRoleFacts.roleViewPolicies.map((p) => ({ ...p, roleId: apiRole.id })),
      ],
      menuItems: scan.menuItems.filter(
        (item) => item.itemId !== 'broken-menu-view' && (item.resolvedViewId ?? !item.viewId),
      ),
    };

    mkdirSync(path.join(dir, 'src/main/java/com/scope/test/view'), { recursive: true });
    writeFileSync(path.join(dir, 'src/main/java/com/scope/test/view/ScopeUiListView.java'), uiViewSource);
    writeFileSync(path.join(dir, 'src/main/java/com/scope/test/view/ScopeApiListView.java'), apiViewSource);

    const findings = runRoleMenuChecks(merged, { workspaceRoot: dir });
    expect(
      findings.some((f) => f.kind === 'view-missing-role-policy' && f.viewId === 'ScopeUi.list'),
    ).toBe(false);
    expect(
      findings.find((f) => f.kind === 'view-missing-role-policy' && f.viewId === 'ScopeApi.list')
        ?.status,
    ).toBe('violation');
    expect(
      findings.find((f) => f.kind === 'view-missing-menu-item' && f.viewId === 'ScopeUi.list')?.status,
    ).toBe('violation');

    rmSync(dir, { recursive: true, force: true });
  });

  it('ignores menu items from menu.xml matched by .cursorignore', async () => {
    const scan = withoutWildcardRoles(await scanProject(E2E_ROOT));
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-menu-xml-ignore-'));
    const menuRel = 'src/main/resources/ignored-menu.xml';
    const orphanSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("cursor-menu-orphan")
@ViewController("CursorMenuOrphan.list")
public class CursorMenuOrphanListView extends StandardListView<Object> {}
`;
    const orphanPath = 'src/main/java/com/check/view/CursorMenuOrphanListView.java';
    mkdirSync(path.join(dir, path.dirname(menuRel)), { recursive: true });
    mkdirSync(path.join(dir, path.dirname(orphanPath)), { recursive: true });
    writeFileSync(path.join(dir, orphanPath), orphanSource);
    writeFileSync(
      path.join(dir, menuRel),
      `<?xml version="1.0" encoding="UTF-8"?>
<menu-config xmlns="http://jmix.io/schema/ui/menu">
  <item id="fake-coverage" view="CursorMenuOrphan.list" title="Ignored"/>
</menu-config>`,
    );
    writeFileSync(path.join(dir, '.cursorignore'), `${menuRel}\n`);

    const orphanFacts = extractJavaFileFacts(orphanSource, orphanPath, 'module:check');
    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      views: [...scan.views, ...orphanFacts.views],
      menuItems: [
        ...scan.menuItems.filter(
          (item) => item.itemId !== 'broken-menu-view' && (item.resolvedViewId ?? !item.viewId),
        ),
        {
          id: 'menu:ignored:orphan',
          menuConfigId: 'menu:ignored',
          menuItemKind: 'item',
          itemId: 'fake-coverage',
          orderIndex: 0,
          viewId: 'CursorMenuOrphan.list',
          resolvedViewId: 'CursorMenuOrphan.list',
          provenance: { file: menuRel, line: 3, confidence: 'explicit' },
        },
      ],
    };

    const findings = runRoleMenuChecks(merged, { workspaceRoot: dir, respectCursorIgnore: true });
    expect(
      findings.find(
        (f) => f.kind === 'view-missing-menu-item' && f.viewId === 'CursorMenuOrphan.list',
      )?.status,
    ).toBe('violation');

    rmSync(dir, { recursive: true, force: true });
  });

  it('narrows @DialogMode menu checks to list views and excludes lookup and dialog-only StandardView', async () => {
    const scan = withoutWildcardRoles(await scanProject(E2E_ROOT));
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-menu-dialog-mode-'));

    const dialogListSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.DialogMode;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("dialog-list-narrow")
@ViewController("DialogModeList.list")
@DialogMode(width = "48em")
public class DialogModeListView extends StandardListView<Object> {}
`;
    const dialogOnlySource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.DialogMode;
import io.jmix.flowui.view.StandardView;
import io.jmix.flowui.view.ViewController;
@Route("import-modal")
@ViewController("Import.dialog")
@DialogMode(width = "32em")
public class ImportDialogView extends StandardView {}
`;
    const lookupSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.LookupComponent;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("pick-item")
@ViewController("Item.lookup")
@LookupComponent("itemsTable")
public class ItemLookupView extends StandardListView<Object> {}
`;

    const dialogListPath = 'src/main/java/com/check/view/DialogModeListView.java';
    const dialogOnlyPath = 'src/main/java/com/check/view/ImportDialogView.java';
    const lookupPath = 'src/main/java/com/check/view/ItemLookupView.java';

    for (const [rel, body] of [
      [dialogListPath, dialogListSource],
      [dialogOnlyPath, dialogOnlySource],
      [lookupPath, lookupSource],
    ] as const) {
      mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), body);
    }

    const dialogListFacts = extractJavaFileFacts(dialogListSource, dialogListPath, 'module:check');
    const dialogOnlyFacts = extractJavaFileFacts(dialogOnlySource, dialogOnlyPath, 'module:check');
    const lookupFacts = extractJavaFileFacts(lookupSource, lookupPath, 'module:check');

    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      views: [...scan.views, ...dialogListFacts.views, ...dialogOnlyFacts.views, ...lookupFacts.views],
      menuItems: scan.menuItems.filter(
        (item) => item.itemId !== 'broken-menu-view' && (item.resolvedViewId ?? !item.viewId),
      ),
    };

    const findings = runRoleMenuChecks(merged, { workspaceRoot: dir });
    expect(
      findings.find((f) => f.kind === 'view-missing-menu-item' && f.viewId === 'DialogModeList.list')
        ?.status,
    ).toBe('violation');
    expect(
      findings.some((f) => f.kind === 'view-missing-menu-item' && f.viewId === 'Import.dialog'),
    ).toBe(false);
    expect(
      findings.some((f) => f.kind === 'view-missing-menu-item' && f.viewId === 'Item.lookup'),
    ).toBe(false);

    rmSync(dir, { recursive: true, force: true });
  });

  it('treats wildcard ViewPolicy as granting access', async () => {
    const scan = await scanProject(E2E_ROOT);
    const findings = runRoleMenuChecks(scan);
    expect(
      findings.some((f) => f.kind === 'view-missing-role-policy' && f.viewId === 'Ticket.list'),
    ).toBe(false);
  });

  it('respects .cursorignore for view sources', async () => {
    const scan = withoutWildcardRoles(await scanProject(E2E_ROOT));
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-menu-ignore-'));
    const relView = 'src/main/java/com/check/view/HiddenListView.java';
    mkdirSync(path.join(dir, path.dirname(relView)), { recursive: true });
    const source = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("hidden")
@ViewController("Hidden.list")
public class HiddenListView extends StandardListView<Object> {}
`;
    writeFileSync(path.join(dir, relView), source);
    writeFileSync(path.join(dir, '.cursorignore'), `${relView}\n`);
    const facts = extractJavaFileFacts(source, relView, 'module:check');
    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      views: [...scan.views, ...facts.views],
    };
    const findings = runRoleMenuChecks(merged, { workspaceRoot: dir, respectCursorIgnore: true });
    expect(findings.some((f) => f.viewId === 'Hidden.list')).toBe(false);
    rmSync(dir, { recursive: true, force: true });
  });

  it('marks menu reachability unknown when bean menu navigation is present', async () => {
    const scan = withoutWildcardRoles(await scanProject(E2E_ROOT));
    const dir = mkdtempSync(path.join(os.tmpdir(), 'role-menu-bean-'));
    const menuRel = 'src/main/resources/menu-bean.xml';
    const beanListSource = `
package com.check.view;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
@Route("bean-nav-list")
@ViewController("BeanNav.list")
public class BeanNavListView extends StandardListView<Object> {}
`;
    const beanListPath = 'src/main/java/com/check/view/BeanNavListView.java';
    mkdirSync(path.join(dir, path.dirname(menuRel)), { recursive: true });
    mkdirSync(path.join(dir, path.dirname(beanListPath)), { recursive: true });
    writeFileSync(path.join(dir, beanListPath), beanListSource);
    writeFileSync(
      path.join(dir, menuRel),
      `<?xml version="1.0" encoding="UTF-8"?>
<menu-config xmlns="http://jmix.io/schema/ui/menu">
  <item id="beanItem" bean="com.example.MenuBean" title="Bean"/>
</menu-config>`,
    );
    const beanFacts = extractJavaFileFacts(beanListSource, beanListPath, 'module:check');
    const merged: ProjectScanResult = {
      ...scan,
      workspaceRoot: dir,
      views: [...scan.views, ...beanFacts.views],
      modules: scan.modules.map((m, i) =>
        i === 0
          ? {
              ...m,
              discoveredFiles: {
                ...m.discoveredFiles,
                menuXmlFiles: [...m.discoveredFiles.menuXmlFiles, menuRel],
              },
            }
          : m,
      ),
    };
    const findings = runRoleMenuChecks(merged, { workspaceRoot: dir });
    const beanNav = findings.find(
      (f) => f.kind === 'view-missing-menu-item' && f.viewId === 'BeanNav.list',
    );
    expect(beanNav?.status).toBe('unknown');
    rmSync(dir, { recursive: true, force: true });
  });
});