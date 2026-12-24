export type NavigationTarget = {
    kind: 'entityCard';
    entityId: string;
    treeNodeId?: string;
} | {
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
export declare function navigationTargetsEqual(a: NavigationTarget, b: NavigationTarget): boolean;
export declare function navigationEntriesEqual(a: NavigationEntry, b: NavigationEntry): boolean;
export interface NavigationTrail {
    entries: readonly NavigationEntry[];
    currentIndex: number;
}
/**
 * Bounded browser-style back/forward history for Jmix object visits.
 */
export declare class NavigationHistory {
    private readonly maxEntries;
    private entries;
    private index;
    private suppressPush;
    constructor(maxEntries?: number);
    /** Returns whether history state changed. */
    push(entry: NavigationEntry): boolean;
    back(): NavigationEntry | undefined;
    forward(): NavigationEntry | undefined;
    canGoBack(): boolean;
    canGoForward(): boolean;
    current(): NavigationEntry | undefined;
    clear(): void;
    getTrail(): NavigationTrail;
    /** Run `fn` without recording navigation triggered by back/forward restoration. */
    runWithoutRecording<T>(fn: () => T): T;
    runWithoutRecordingAsync<T>(fn: () => Promise<T>): Promise<T>;
}
//# sourceMappingURL=navigation-history.d.ts.map