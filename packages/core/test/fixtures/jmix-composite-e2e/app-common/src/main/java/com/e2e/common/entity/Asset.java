package com.e2e.common.entity;

import io.jmix.core.metamodel.annotation.InstanceName;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

@JmixEntity(name = "e2e_Asset")
@Entity
@Table(name = "E2E_ASSET")
public class Asset extends BaseEntity {
    @Id
    @Column(name = "ID")
    private UUID id;

    @InstanceName
    @Column(name = "NAME")
    private String name;
}