package com.fixture.view;

import com.fixture.entity.Order;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.DialogWindows;
import io.jmix.flowui.ViewNavigators;
import io.jmix.flowui.view.StandardView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;
import org.springframework.beans.factory.annotation.Autowired;

@Route(value = "nav-java", layout = MainView.class)
@ViewController("NavJava.hub")
@ViewDescriptor("nav-from-java-view.xml")
public class NavFromJavaView extends StandardView {

    @Autowired
    private ViewNavigators viewNavigators;
    @Autowired
    private DialogWindows dialogWindows;

    private Class<?> runtimeViewClass;

    void openListExplicit() {
        viewNavigators.view(this, OrderListView.class).navigate();
    }

    void openDetailDerived() {
        viewNavigators.detailView(this, Order.class).navigate();
    }

    void openDialogDetail() {
        dialogWindows.detail(this, Order.class).editEntity(new Order()).open();
    }

    void openDynamic() {
        viewNavigators.view(this, runtimeViewClass).navigate();
    }
}