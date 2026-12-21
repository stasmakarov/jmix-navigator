package com.fixture.security;

import com.fixture.entity.Customer;
import com.fixture.entity.Order;
import io.jmix.security.role.annotation.EntityPolicy;
import io.jmix.security.role.annotation.ResourceRole;

@ResourceRole(name = "Customer Order", code = "customer-order")
@EntityPolicy(entityClass = Customer.class, actions = { "READ", "UPDATE" })
@EntityPolicy(entityClass = Order.class, actions = { "READ", "CREATE" })
public interface CustomerOrderRole {
}
