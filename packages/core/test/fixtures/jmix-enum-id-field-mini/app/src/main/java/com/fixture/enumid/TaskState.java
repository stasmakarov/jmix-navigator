package com.fixture.enumid;

import io.jmix.core.metamodel.datatype.EnumClass;

public enum TaskState implements EnumClass<String> {
  NEW("NEW"),
  CLOSED("CLOSED");

  private final String id;

  TaskState(String id) {
    this.id = id;
  }

  @Override
  public String getId() {
    return id;
  }

  public static TaskState fromId(String id) {
    for (TaskState value : values()) {
      if (value.id.equals(id)) {
        return value;
      }
    }
    return null;
  }
}