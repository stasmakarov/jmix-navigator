package com.props.entity;

import io.jmix.core.entity.annotation.JmixGeneratedValue;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@JmixEntity(name = "props_Customer")
@Entity(name = "props_Customer")
@Table(name = "PROPS_CUSTOMER")
public class props_Customer {
    @Id
    @JmixGeneratedValue
    private Long id;
}