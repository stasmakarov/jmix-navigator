package com.fixture.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;

import java.util.UUID;

@JmixEntity
@Entity
public class OrderNote {
    @Id
    private UUID id;

    @OneToOne
    @JoinColumn(name = "ORDER_ID")
    private Order order;

    private String text;
}