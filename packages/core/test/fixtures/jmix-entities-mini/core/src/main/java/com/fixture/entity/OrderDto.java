package com.fixture.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;

import java.util.UUID;

/** DTO entity: @JmixEntity without Jakarta @Entity. */
@JmixEntity(name = "fixt_OrderDto")
public class OrderDto {
    private UUID id;
    private String title;
}