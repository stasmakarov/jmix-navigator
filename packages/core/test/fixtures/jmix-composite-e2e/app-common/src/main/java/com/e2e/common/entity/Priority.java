package com.e2e.common.entity;

import io.jmix.core.metamodel.datatype.EnumClass;

public enum Priority implements EnumClass<String> {
    LOW("low"),
    HIGH("high");

    private final String id;

    Priority(String id) {
        this.id = id;
    }

    @Override
    public String getId() {
        return id;
    }
}