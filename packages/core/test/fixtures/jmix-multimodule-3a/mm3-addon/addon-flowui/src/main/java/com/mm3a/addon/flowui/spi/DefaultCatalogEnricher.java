package com.mm3a.addon.flowui.spi;

import com.mm3a.addon.spi.CatalogEnricher;

public class DefaultCatalogEnricher implements CatalogEnricher {

    @Override
    public String enrich(String code) {
        return code;
    }
}