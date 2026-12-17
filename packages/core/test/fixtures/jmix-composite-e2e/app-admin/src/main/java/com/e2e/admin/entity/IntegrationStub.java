package com.e2e.admin.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;

import java.util.UUID;

/** References an entity from the missing external-engine composite build. */
@JmixEntity
@Entity
public class IntegrationStub {
    @Id
    private UUID id;

    @ManyToOne
    @JoinColumn(name = "EXTERNAL_ACCOUNT_ID")
    private com.external.engine.EngineAccount externalAccount;
}