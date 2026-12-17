package com.fixture.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;

import java.util.UUID;

@JmixEntity
@Entity
public class Tag {
    @Id
    private UUID id;
    private String label;
}