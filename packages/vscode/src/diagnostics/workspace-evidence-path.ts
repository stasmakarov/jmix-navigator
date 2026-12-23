import path from 'node:path';

import { isPathInsideWorkspace, isRealPathInsideWorkspace } from '@jmix-navigator/core';

import { toUriJoinSegments } from '../commands/open-at-location-utils.js';

/** Repo-relative path safe for webview messages and diagnostic URIs (no `..`). */
export function isRepoRelativeEvidencePathAllowed(file: string): boolean {
  return toUriJoinSegments(file).length > 0;
}

/**
 * True when {@link repoRelativeFile} resolves under {@link workspaceRoot} and is not cursor-blocked at open time.
 */
export function isWorkspaceContainedEvidencePath(
  workspaceRoot: string,
  repoRelativeFile: string,
): boolean {
  if (!isRepoRelativeEvidencePathAllowed(repoRelativeFile)) {
    return false;
  }
  const abs = path.join(path.resolve(workspaceRoot), ...repoRelativeFile.replace(/\\/g, '/').split('/'));
  if (!isPathInsideWorkspace(abs, workspaceRoot)) {
    return false;
  }
  return isRealPathInsideWorkspace(abs, workspaceRoot);
}