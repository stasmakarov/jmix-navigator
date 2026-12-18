package com.fixture.security;

import io.jmix.security.role.annotation.ResourceRole;

@ResourceRole(code = CODE)
public interface AuthorRole {
    String CODE = "fixture-author";
}