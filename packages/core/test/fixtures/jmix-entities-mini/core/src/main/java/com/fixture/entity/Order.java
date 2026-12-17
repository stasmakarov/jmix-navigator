package com.fixture.entity;

import io.jmix.core.metamodel.annotation.Composition;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;

import java.util.List;
import java.util.Set;
import java.util.SortedSet;
import java.util.UUID;
import java.util.Collection;
@JmixEntity
@Entity
public class Order {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "CUSTOMER_ID")
    private Customer customer;

    @Composition
    @OneToMany(mappedBy = "order", fetch = FetchType.EAGER)
    private List<OrderLine> lines;

    @OneToOne(mappedBy = "order", fetch = FetchType.LAZY)
    private OrderNote note;

    @ManyToMany
    private Set<Tag> tags;

    @OneToMany(targetEntity = OrderLine.class)
    private java.util.List<OrderLine> explicitTargetLines;

    @ManyToMany
    private SortedSet<Tag> sortedTags;

    @OneToMany
    private Collection<Tag> tagCollection;
}