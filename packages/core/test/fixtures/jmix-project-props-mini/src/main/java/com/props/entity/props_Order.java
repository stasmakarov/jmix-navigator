package com.props.entity;

import io.jmix.core.entity.annotation.JmixGeneratedValue;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@JmixEntity(name = "props_Order")
@Entity(name = "props_Order")
@Table(name = "PROPS_ORDER")
public class props_Order {
    @Id
    @JmixGeneratedValue
    private Long id;
}