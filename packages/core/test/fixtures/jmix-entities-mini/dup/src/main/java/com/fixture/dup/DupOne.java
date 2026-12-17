package com.fixture.dup;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;

@JmixEntity(name = "fixt_Dup")
@Entity(name = "fixt_Dup")
public class DupOne {
    @Id
    private Long id;
}