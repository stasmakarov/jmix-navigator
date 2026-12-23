package com.mm3a.primary.entity;

import com.mm3a.addon.entity.BaseParty;
import io.jmix.core.entity.annotation.ReplaceEntity;
import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.DiscriminatorValue;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@ReplaceEntity(BaseParty.class)
@JmixEntity(name = "mm3a_ExtParty")
@Entity
@Table(name = "MM3A_PARTY")
@DiscriminatorValue("EXT")
public class ExtParty extends BaseParty {

    private String extNote;

    public String getExtNote() {
        return extNote;
    }

    public void setExtNote(String extNote) {
        this.extNote = extNote;
    }
}