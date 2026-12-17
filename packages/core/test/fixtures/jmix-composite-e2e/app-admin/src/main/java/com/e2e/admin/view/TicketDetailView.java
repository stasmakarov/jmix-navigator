package com.e2e.admin.view;

import com.e2e.common.entity.Ticket;
import io.jmix.flowui.view.PrimaryDetailView;
import io.jmix.flowui.view.StandardDetailView;
import io.jmix.flowui.view.ViewController;
import io.jmix.flowui.view.ViewDescriptor;

@ViewController(id = "Ticket.detail")
@ViewDescriptor("sub/ticket-detail-view.xml")
@PrimaryDetailView(Ticket.class)
public class TicketDetailView extends StandardDetailView<Ticket> {
}