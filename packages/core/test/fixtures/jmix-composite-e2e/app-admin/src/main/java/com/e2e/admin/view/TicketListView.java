package com.e2e.admin.view;

import com.e2e.common.entity.Ticket;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.LookupComponent;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@Route(value = "tickets", layout = MainView.class)
@ViewController("Ticket.list")
@ViewDescriptor("ticket-list-view.xml")
@LookupComponent("ticketsTable")
public class TicketListView extends StandardListView<Ticket> {
}