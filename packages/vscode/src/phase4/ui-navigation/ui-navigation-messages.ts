export type UiNavigationWebviewMessage =
  | { type: 'openLocation'; file: string; line: number }
  | { type: 'copyMermaid' }
  | { type: 'refresh' }
  | { type: 'focusView'; viewId: string };

export interface UiNavigationMessageHandlers {
  openAtLocation(file: string, line: number): Promise<void>;
  copyMermaid(): Promise<void>;
  refresh(): Promise<void>;
}

export async function handleUiNavigationMessage(
  msg: unknown,
  handlers: UiNavigationMessageHandlers,
): Promise<void> {
  if (!msg || typeof msg !== 'object' || !('type' in msg)) {
    return;
  }
  const type = (msg as { type: unknown }).type;
  if (type === 'openLocation') {
    const file = (msg as { file?: unknown }).file;
    const line = (msg as { line?: unknown }).line;
    if (typeof file === 'string' && typeof line === 'number') {
      await handlers.openAtLocation(file, line);
    }
    return;
  }
  if (type === 'copyMermaid') {
    await handlers.copyMermaid();
    return;
  }
  if (type === 'refresh') {
    await handlers.refresh();
  }
}