/**
 * Reject tool payloads that accidentally embed the absolute workspace root
 * (MCP responses must use repo-relative paths only).
 */
export function assertNoWorkspacePathLeak(
  payload: unknown,
  workspaceRoot: string,
): void {
  if (!workspaceRoot || workspaceRoot.length < 2) {
    return;
  }
  const normalized = workspaceRoot.replace(/\\/g, '/');
  const json = JSON.stringify(payload);
  if (json.includes(normalized)) {
    throw new Error('MCP response leaked absolute workspace path');
  }
}