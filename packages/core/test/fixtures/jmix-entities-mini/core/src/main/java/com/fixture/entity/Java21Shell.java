package com.fixture.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;

import java.util.UUID;

@JmixEntity
@Entity
public sealed class Java21Shell permits Java21ShellExt {
    @Id
    private UUID id;

    private String payload = """
            multi
            line
            """;

    private int computed = switch (1) {
        case 1 -> 2;
        default -> 0;
    };
}

final class Java21ShellExt extends Java21Shell {
}