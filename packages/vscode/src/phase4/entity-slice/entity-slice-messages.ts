export async function handleEntitySliceMessage(
  msg: unknown,
  handlers: {
    openAtLocation(file: string, line: number): Promise<void>;
    copyErMermaid(): Promise<void>;
    copySliceMermaid(): Promise<void>;
    refresh(): Promise<void>;
  },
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
  if (type === 'copyErMermaid') {
    await handlers.copyErMermaid();
    return;
  }
  if (type === 'copySliceMermaid') {
    await handlers.copySliceMermaid();
    return;
  }
  if (type === 'refresh') {
    await handlers.refresh();
  }
}