import { type ProjectScanResult } from '@jmix-navigator/core';
export interface FocusCandidate {
    id: string;
    label: string;
    kind: string;
}
/**
 * Lists focus targets using the same stable node ids as `buildFocusGraph` / `buildFocusAdjacency`.
 */
export declare function listFocusCandidatesFromScan(scan: ProjectScanResult): FocusCandidate[];
//# sourceMappingURL=list-focus-candidates.d.ts.map