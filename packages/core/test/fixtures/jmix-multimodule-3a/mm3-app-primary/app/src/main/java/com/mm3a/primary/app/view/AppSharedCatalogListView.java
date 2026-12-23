package com.mm3a.primary.app.view;

import com.mm3a.addon.flowui.view.ExtSharedCatalogListView;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.DefaultMainViewParent;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@Route(value = "mm3a-catalog", layout = DefaultMainViewParent.class)
@ViewController("mm3a.Catalog.list")
@ViewDescriptor("app-shared-catalog-list-view.xml")
public class AppSharedCatalogListView extends ExtSharedCatalogListView {
}