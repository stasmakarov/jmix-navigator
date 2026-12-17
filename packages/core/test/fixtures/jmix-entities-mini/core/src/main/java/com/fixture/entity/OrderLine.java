package com.fixture.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;

import java.math.BigDecimal;
import java.util.UUID;

@JmixEntity
@Entity
public class OrderLine {
    @Id
    private UUID id;

    @ManyToOne
    @JoinColumn(name = "ORDER_ID")
    private Order order;

    private BigDecimal amount;
}