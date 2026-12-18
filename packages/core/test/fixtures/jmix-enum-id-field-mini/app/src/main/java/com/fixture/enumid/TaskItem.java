package com.fixture.enumid;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;

import java.util.UUID;

@JmixEntity
@Entity
public class TaskItem {
  @Id
  private UUID id;

  @Column(name = "STATE_ID")
  private String state;

  public TaskState getState() {
    return state == null ? null : TaskState.fromId(state);
  }

  public void setState(TaskState state) {
    this.state = state == null ? null : state.getId();
  }
}