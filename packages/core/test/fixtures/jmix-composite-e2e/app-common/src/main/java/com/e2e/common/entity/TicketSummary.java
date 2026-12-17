package com.e2e.common.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;

import java.util.UUID;

@JmixEntity
@Entity
public class TicketSummary {
    @Id
    private UUID id;

    @OneToOne
    @JoinColumn(name = "TICKET_ID")
    private Ticket ticket;

    private String note;
}