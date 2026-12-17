package com.e2e.common.security;

import io.jmix.security.role.annotation.EntityPolicy;
import io.jmix.security.role.annotation.MenuPolicy;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.ViewPolicy;

@ResourceRole(code = "wildcard-pack")
public interface WildcardRoles {
    @EntityPolicy(entityName = "*", actions = "ALL")
  @ViewPolicy(viewIds = "*")
  @MenuPolicy(menuIds = "*")
  void allAccess();
}