/** Cross-reload focus center stack for StarTree back/forward (when viewer history is exhausted). */
export class FocusCenterHistory {
  private stack: string[] = [];
  private index = -1;

  push(focusId: string): void {
    if (this.index >= 0 && this.stack[this.index] === focusId) {
      return;
    }
    if (this.index < this.stack.length - 1) {
      this.stack = this.stack.slice(0, this.index + 1);
    }
    this.stack.push(focusId);
    this.index = this.stack.length - 1;
  }

  navigate(delta: -1 | 1): string | undefined {
    const next = this.index + delta;
    if (next < 0 || next >= this.stack.length) {
      return undefined;
    }
    this.index = next;
    return this.stack[next];
  }

  get canBack(): boolean {
    return this.index > 0;
  }

  get canForward(): boolean {
    return this.index >= 0 && this.index < this.stack.length - 1;
  }

  snapshot(): string[] {
    return this.stack.slice();
  }
}