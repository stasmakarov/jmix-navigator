export type NavigationTarget =
  | {
      kind: 'entityCard';
      entityId: string;
      treeNodeId?: string;
    }
  | {
      kind: 'location';
      file: string;
      line: number;
      treeNodeId?: string;
    };

export interface NavigationEntry {
  /** Stable logical object id, e.g. `entity:…`, `view:…`. */
  id: string;
  kind: string;
  label: string;
  target: NavigationTarget;
}

export function navigationTargetsEqual(a: NavigationTarget, b: NavigationTarget): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  if (a.kind === 'entityCard' && b.kind === 'entityCard') {
    return a.entityId === b.entityId;
  }
  if (a.kind === 'location' && b.kind === 'location') {
    return a.file === b.file && a.line === b.line;
  }
  return false;
}

export function navigationEntriesEqual(a: NavigationEntry, b: NavigationEntry): boolean {
  return a.id === b.id && navigationTargetsEqual(a.target, b.target);
}

export interface NavigationTrail {
  entries: readonly NavigationEntry[];
  currentIndex: number;
}

/**
 * Bounded browser-style back/forward history for Jmix object visits.
 */
export class NavigationHistory {
  private entries: NavigationEntry[] = [];
  private index = -1;
  private suppressPush = false;

  constructor(private readonly maxEntries = 50) {}

  /** Returns whether history state changed. */
  push(entry: NavigationEntry): boolean {
    if (this.suppressPush) {
      return false;
    }
    const current = this.current();
    if (current && navigationEntriesEqual(current, entry)) {
      return false;
    }

    if (this.index < this.entries.length - 1) {
      this.entries.length = this.index + 1;
    }

    this.entries.push(entry);
    this.index = this.entries.length - 1;

    while (this.entries.length > this.maxEntries) {
      this.entries.shift();
      this.index -= 1;
    }

    return true;
  }

  back(): NavigationEntry | undefined {
    if (!this.canGoBack()) {
      return undefined;
    }
    this.index -= 1;
    return this.current();
  }

  forward(): NavigationEntry | undefined {
    if (!this.canGoForward()) {
      return undefined;
    }
    this.index += 1;
    return this.current();
  }

  canGoBack(): boolean {
    return this.index > 0;
  }

  canGoForward(): boolean {
    return this.index >= 0 && this.index < this.entries.length - 1;
  }

  current(): NavigationEntry | undefined {
    if (this.index < 0 || this.index >= this.entries.length) {
      return undefined;
    }
    return this.entries[this.index];
  }

  clear(): void {
    this.entries = [];
    this.index = -1;
  }

  getTrail(): NavigationTrail {
    return { entries: [...this.entries], currentIndex: this.index };
  }

  /** Run `fn` without recording navigation triggered by back/forward restoration. */
  runWithoutRecording<T>(fn: () => T): T {
    const prev = this.suppressPush;
    this.suppressPush = true;
    try {
      return fn();
    } finally {
      this.suppressPush = prev;
    }
  }

  async runWithoutRecordingAsync<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.suppressPush;
    this.suppressPush = true;
    try {
      return await fn();
    } finally {
      this.suppressPush = prev;
    }
  }
}