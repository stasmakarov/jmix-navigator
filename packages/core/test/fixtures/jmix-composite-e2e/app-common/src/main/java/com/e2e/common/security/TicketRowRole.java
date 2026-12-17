package com.e2e.common.security;

import com.e2e.common.entity.Ticket;
import io.jmix.security.role.annotation.JpqlRowLevelPolicy;
import io.jmix.security.role.annotation.RowLevelRole;

@RowLevelRole(code = "ticket-row")
public interface TicketRowRole {
    @JpqlRowLevelPolicy(entityClass = Ticket.class, where = "{E}.priority = 'HIGH'")
    void highPriorityOnly();
}