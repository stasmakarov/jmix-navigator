export interface GraphLimitOptions {
  maxDepth?: number;
  maxNodes?: number;
  maxEdges?: number;
  signal?: AbortSignal;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

export function clampDepth(depth: number | undefined, defaultDepth: number, maxDepth: number): number {
  const d = depth ?? defaultDepth;
  return Math.min(Math.max(d, 1), maxDepth);
}

export function clampPositive(limit: number | undefined, defaultLimit: number): number {
  const l = limit ?? defaultLimit;
  return Math.max(1, l);
}