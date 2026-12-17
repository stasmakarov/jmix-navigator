package com.e2e.admin.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;

import java.util.UUID;

@JmixEntity(name = "e2e_AdminReportDto")
public class AdminReportDto {
    private UUID id;
    private String title;
}