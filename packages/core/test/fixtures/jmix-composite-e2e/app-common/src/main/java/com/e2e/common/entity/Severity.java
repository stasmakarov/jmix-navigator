package com.e2e.common.entity;

import io.jmix.core.metamodel.datatype.EnumClass;

public enum Severity implements EnumClass<Integer> {
    MINOR(1),
    MAJOR(2);

    private final Integer id;

    Severity(Integer id) {
        this.id = id;
    }

    @Override
    public Integer getId() {
        return id;
    }
}