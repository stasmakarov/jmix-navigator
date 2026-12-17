package com.e2e.common.entity;

import io.jmix.core.metamodel.annotation.Composition;
import io.jmix.core.metamodel.annotation.InstanceName;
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
import java.util.UUID;

@JmixEntity(name = "e2e_Ticket")
@Entity
public class Ticket {
    @Id
    private UUID id;

    private Priority priority;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ASSET_ID")
    private Asset asset;

    @Composition
    @OneToMany(mappedBy = "ticket", fetch = FetchType.EAGER)
    private List<TicketLine> lines;

    @OneToOne(mappedBy = "ticket", fetch = FetchType.LAZY)
    private TicketSummary summary;

    @ManyToMany
    private Set<Label> labels;

    @InstanceName
    public String getDisplayName() {
        return "ticket";
    }
}