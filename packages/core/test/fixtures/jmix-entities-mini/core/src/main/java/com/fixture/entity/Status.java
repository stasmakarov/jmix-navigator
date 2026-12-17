package com.fixture.entity;

import io.jmix.core.metamodel.datatype.EnumClass;

import java.io.Serializable;

public enum Status implements Serializable, EnumClass<String> {
    ACTIVE("A"),
    INACTIVE("I");

    private final String id;

    Status(String id) {
        this.id = id;
    }

    @Override
    public String getId() {
        return id;
    }
}