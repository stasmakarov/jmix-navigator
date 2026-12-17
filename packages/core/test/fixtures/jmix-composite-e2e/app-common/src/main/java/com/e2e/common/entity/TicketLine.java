package com.e2e.common.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;

import java.math.BigDecimal;
import java.util.UUID;

@JmixEntity
@Entity
public class TicketLine {
    @Id
    private UUID id;

    @ManyToOne
    @JoinColumn(name = "TICKET_ID")
    private Ticket ticket;

    private BigDecimal amount;
}