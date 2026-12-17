package com.e2e.common.security;

import com.e2e.common.entity.Ticket;
import io.jmix.security.role.annotation.EntityPolicy;
import io.jmix.security.role.annotation.ResourceRole;
import io.jmix.security.role.annotation.ViewPolicy;

@ResourceRole(name = "Ticket Reader", code = "ticket-reader", scope = "UI")
@EntityPolicy(entityClass = Ticket.class, actions = "READ")
@ViewPolicy(viewIds = { "Ticket.list", "unknown.view" })
public interface TicketReaderRole {
    @EntityPolicy(entityName = "e2e_Ticket", actions = { "READ", "UPDATE" })
    void ticketMutation();
}