package com.mm3a.addon.event;

public class CatalogItemChangedEvent {

    private final String code;

    public CatalogItemChangedEvent(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}