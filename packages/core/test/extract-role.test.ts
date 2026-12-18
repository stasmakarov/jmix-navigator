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