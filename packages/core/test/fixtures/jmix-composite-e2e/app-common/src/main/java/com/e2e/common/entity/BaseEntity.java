package com.e2e.common.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.Version;

@JmixEntity
@MappedSuperclass
public abstract class BaseEntity {
    @Version
    private Integer version;
}