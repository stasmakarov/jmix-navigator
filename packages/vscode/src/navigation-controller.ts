import type { OpenAtLocationArgs } from './commands/open-at-location.js';
import {
  navigationEntryForEntityCard,
  navigationEntryFromOpenLocationHint,
  type OpenAtLocationHistoryHint,
} from './navigation-entry.js';
import { NavigationHistory, type NavigationEntry } from './navigation-history.js';

export const NAV_CAN_GO_BACK_CONTEXT = 'jmixNavigator.canGoBack';
export const NAV_CAN_GO_FORWARD_CONTEXT = 'jmixNavigator.canGoForward';

export interface NavigationControllerDeps {
  executeCommand(command: string, ...rest: unknown[]): Promise<unknown>;
  revealEntityCard(entityId: string): void;
  openAtLocation(args: OpenAtLocationArgs): Promise<void>;
  revealTreeNode(treeNodeId: string): Promise<void>;
  showInformationMessage(message: string): void;
  entityExists(entityId: string): boolean;
  locationReachable(file: string): Promise<boolean>;
}

export class NavigationController {
  readonly history = new NavigationHistory(50);

  constructor(private readonly deps: NavigationControllerDeps) {}

  async recordEntry(entry: NavigationEntry): Promise<void> {
    if (this.history.push(entry)) {
      await this.syncContextKeys();
    }
  }

  recordOpenAtLocation(file: string, line: number, hint?: OpenAtLocationHistoryHint): void {
    if (!hint) {
      return;
    }
    void this.recordEntry(navigationEntryFromOpenLocationHint(hint, file, line));
  }

  recordEntityCardVisit(entityId: string, label: string, treeNodeId?: string): void {
    void this.recordEntry(navigationEntryForEntityCard(entityId, label, treeNodeId));
  }

  async syncContextKeys(): Promise<void> {
    await this.deps.executeCommand(
      'setContext',
      NAV_CAN_GO_BACK_CONTEXT,
      this.history.canGoBack(),
    );
    await this.deps.executeCommand(
      'setContext',
      NAV_CAN_GO_FORWARD_CONTEXT,
      this.history.canGoForward(),
    );
  }

  async navigateBack(): Promise<void> {
    const entry = this.history.back();
    if (!entry) {
      await this.syncContextKeys();
      return;
    }
    await this.syncContextKeys();
    await this.restoreEntry(entry);
  }

  async navigateForward(): Promise<void> {
    const entry = this.history.forward();
    if (!entry) {
      await this.syncContextKeys();
      return;
    }
    await this.syncContextKeys();
    await this.restoreEntry(entry);
  }

  private async restoreEntry(entry: NavigationEntry): Promise<void> {
    const ok = await this.history.runWithoutRecordingAsync(() => this.applyTarget(entry));
    if (!ok) {
      this.deps.showInformationMessage(
        `Jmix Navigator: "${entry.label}" is no longer available in the current scan.`,
      );
    }
  }

  private async applyTarget(entry: NavigationEntry): Promise<boolean> {
    const target = entry.target;
    if (target.kind === 'entityCard') {
      if (!this.deps.entityExists(target.entityId)) {
        return false;
      }
      this.deps.revealEntityCard(target.entityId);
      if (target.treeNodeId) {
        await this.deps.revealTreeNode(target.treeNodeId);
      }
      return true;
    }

    if (!(await this.deps.locationReachable(target.file))) {
      return false;
    }
    await this.deps.openAtLocation({ file: target.file, line: target.line });
    if (target.treeNodeId) {
      await this.deps.revealTreeNode(target.treeNodeId);
    }
    return true;
  }

  clear(): void {
    this.history.clear();
    void this.syncContextKeys();
  }
}