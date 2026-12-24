export type PathQueueOperation = {
    type: 'update' | 'remove';
    path: string;
};
export type PathQueueFlush = (operations: PathQueueOperation[]) => void | Promise<void>;
/** Coalesce file events by path; last operation per path wins until flush. */
export declare class DebouncedPathQueue {
    private readonly delayMs;
    private readonly flush;
    private readonly pending;
    private timer;
    constructor(delayMs: number, flush: PathQueueFlush);
    schedule(operation: PathQueueOperation): void;
    private runFlush;
    dispose(): void;
}
//# sourceMappingURL=path-queue.d.ts.map