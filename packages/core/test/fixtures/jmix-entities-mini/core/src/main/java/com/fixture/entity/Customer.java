package com.fixture.entity;

import io.jmix.core.metamodel.annotation.InstanceName;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

@JmixEntity(name = "fixt_Customer")
@Entity(name = "fixt_Customer")
@Table(name = "FIXT_CUSTOMER")
public class Customer extends BaseEntity {
    @Id
    @Column(name = "ID")
    private UUID id;

    @InstanceName
    @Column(name = "NAME")
    private String name;

    @Column(name = "CODE", nullable = false)
    private String code;

    @Column(name = "NOTE", nullable = true)
    private String note;
}