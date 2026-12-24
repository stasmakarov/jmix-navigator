import * as vscode from 'vscode';
import type { OpenAtLocationHistoryHint } from '../navigation-entry.js';
export interface OpenAtLocationArgs {
    /** Repo-relative POSIX or platform path segment. */
    file: string;
    /** 1-based line number. */
    line: number;
    /** When set (tree navigation), records a visit in back/forward history. */
    history?: OpenAtLocationHistoryHint;
}
export { editorLineFromOneBased, normalizeRepoRelativeFile, toUriJoinSegments, } from './open-at-location-utils.js';
export declare function openAtLocation(args: OpenAtLocationArgs, folder?: vscode.WorkspaceFolder): Promise<void>;
//# sourceMappingURL=open-at-location.d.ts.map