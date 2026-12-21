import { describe, expect, it } from 'vitest';

import { extractJavaFileFacts } from '../src/scanner/java/extract-file-facts.js';

const MODULE = 'module:app';

describe('extractJavaFileFacts — roles', () => {
  it('extracts type- and method-level policies including wildcards and repeatables', () => {
    const facts = extractJavaFileFacts(
      `
package com.app.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
import io.jmix.security.role.annotation.ViewPolicy;
@ResourceRole(code = "r1")
@EntityPolicy(entityName = "e2e_Order", actions = "READ")
@ViewPolicy(viewIds = "Order.list")
public interface OrderRole {
  @EntityPolicy(entityName = "*", actions = "ALL")
  @EntityPolicy(entityName = "e2e_Line", actions = "UPDATE")
  @ViewPolicy(viewIds = { "*", "Order.detail" })
  void policies();
}
`,
      'OrderRole.java',
      MODULE,
    );
    expect(facts.roles).toHaveLength(1);
    expect(facts.roles[0].roleKind).toBe('resource');
    expect(facts.roleEntityPolicies.length).toBeGreaterThanOrEqual(3);
    const wild = facts.roleEntityPolicies.find((p) => p.wildcardEntity);
    expect(wild?.actions).toContain('ALL');
    const viewWild = facts.roleViewPolicies.find((p) => p.wildcardViews);
    expect(viewWild).toBeDefined();
    expect(viewWild?.viewIds).toEqual(['*', 'Order.detail']);
  });

  it('extracts every element of multi-value policy arrays, including trailing commas', () => {
    const facts = extractJavaFileFacts(
      `
package com.app.security;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.EntityPolicy;
import io.jmix.security.role.annotation.EntityAttributePolicy;
import io.jmix.security.role.annotation.ViewPolicy;
import io.jmix.security.role.annotation.MenuPolicy;
import io.jmix.security.role.annotation.SpecificPolicy;
@ResourceRole(code = "multi")
@ViewPolicy(viewIds = { "viewA", "viewB", "viewC" })
@MenuPolicy(menuIds = { "menuA", "menuB", })
@EntityPolicy(entityName = "e2e_Order", actions = { "READ", "UPDATE" })
@EntityAttributePolicy(entityName = "e2e_Order", attributes = { "number", "status" }, action = "VIEW")
@SpecificPolicy(resources = { "ui.loginToUi", "datatools.import" })
public interface MultiRole {
  @ViewPolicy(viewIds = "solo.view")
  @MenuPolicy(menuIds = "solo.menu")
  void singles();
}
`,
      'MultiRole.java',
      MODULE,
    );
    const views = facts.roleViewPolicies.flatMap((p) => p.viewIds);
    expect(views).toEqual(expect.arrayContaining(['viewA', 'viewB', 'viewC', 'solo.view']));
    const menus = facts.roleMenuPolicies.flatMap((p) => p.menuIds);
    expect(menus).toEqual(expect.arrayContaining(['menuA', 'menuB', 'solo.menu']));
    const actions = facts.roleEntityPolicies.find((p) => p.entityNameRef === 'e2e_Order')?.actions;
    expect(actions).toEqual(['READ', 'UPDATE']);
    expect(facts.roleEntityAttributePolicies[0]?.attributes).toEqual(['number', 'status']);
    expect(facts.roleSpecificPolicies[0]?.resources).toEqual(['ui.loginToUi', 'datatools.import']);
  });

  it('resolves role code from a static String constant on the same type', () => {
    const facts = extractJavaFileFacts(
      `
package com.fixture.security;
import io.jmix.security.role.annotation.ResourceRole;
@ResourceRole(code = CODE)
public interface AuthorRole {
  String CODE = "fixture-author";
}
`,
      'AuthorRole.java',
      MODULE,
    );
    expect(facts.roles).toHaveLength(1);
    expect(facts.roles[0].code).toBe('fixture-author');
    expect(facts.roles[0].codeExpression).toBe('CODE');
  });
});
