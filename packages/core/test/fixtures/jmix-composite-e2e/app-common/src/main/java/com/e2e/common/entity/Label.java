package com.e2e.common.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;

import java.util.UUID;

@JmixEntity
@Entity
public class Label {
    @Id
    private UUID id;

    private String code;
}