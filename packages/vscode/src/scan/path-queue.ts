export type PathQueueOperation = { type: 'update' | 'remove'; path: string };

export type PathQueueFlush = (operations: PathQueueOperation[]) => void | Promise<void>;

/** Coalesce file events by path; last operation per path wins until flush. */
export class DebouncedPathQueue {
  private readonly pending = new Map<string, PathQueueOperation>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly delayMs: number,
    private readonly flush: PathQueueFlush,
  ) {}

  schedule(operation: PathQueueOperation): void {
    this.pending.set(operation.path, operation);
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      void this.runFlush();
    }, this.delayMs);
  }

  private async runFlush(): Promise<void> {
    const operations = [...this.pending.values()];
    this.pending.clear();
    this.timer = undefined;
    if (operations.length === 0) {
      return;
    }
    await this.flush(operations);
  }

  dispose(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.pending.clear();
  }
}