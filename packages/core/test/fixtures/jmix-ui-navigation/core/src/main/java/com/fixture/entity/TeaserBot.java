package com.fixture.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;
import java.util.UUID;

@JmixEntity
@Entity
public class TeaserBot {
    @Id
    private UUID id;

    @ManyToOne
    private TeaserCampaign campaign;

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public TeaserCampaign getCampaign() {
        return campaign;
    }

    public void setCampaign(TeaserCampaign campaign) {
        this.campaign = campaign;
    }
}