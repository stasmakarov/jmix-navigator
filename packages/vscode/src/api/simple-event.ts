import type * as vscode from 'vscode';

/** Minimal event emitter for extension API (unit-testable without the VS Code host). */
export function createSimpleEvent<T>(): {
  event: vscode.Event<T>;
  fire: (value: T) => void;
  dispose: () => void;
} {
  const listeners = new Set<(e: T) => void>();
  const event = ((listener: (e: T) => void) => {
    listeners.add(listener);
    return {
      dispose: () => {
        listeners.delete(listener);
      },
    };
  }) as vscode.Event<T>;

  return {
    event,
    fire: (value: T) => {
      for (const listener of listeners) {
        listener(value);
      }
    },
    dispose: () => {
      listeners.clear();
    },
  };
}