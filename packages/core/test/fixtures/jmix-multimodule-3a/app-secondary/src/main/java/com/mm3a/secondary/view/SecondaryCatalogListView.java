package com.mm3a.secondary.view;

import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.DefaultMainViewParent;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@Route(value = "mm3a-catalog", layout = DefaultMainViewParent.class)
@ViewController("mm3a.Catalog.list")
@ViewDescriptor("secondary-catalog-list-view.xml")
public class SecondaryCatalogListView extends StandardListView<Object> {
}