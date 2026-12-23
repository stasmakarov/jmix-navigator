package com.mm3a.primary.listener;

import com.mm3a.addon.event.CatalogItemChangedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

@Component
public class CatalogItemChangedListener {

    @EventListener
    public void onCatalogItemChanged(CatalogItemChangedEvent event) {
        // fixture: cross-module listener edge
    }
}