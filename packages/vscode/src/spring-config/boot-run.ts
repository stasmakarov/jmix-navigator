/**
 * Build Gradle bootRun arguments for Spring profile activation.
 * Values are passed as a single `--args=...` token without shell concatenation of user input.
 */
export function buildBootRunArgumentList(activeProfiles: readonly string[]): string[] {
  if (activeProfiles.length === 0) {
    return [];
  }
  const joined = activeProfiles.join(',');
  const argsValue = `--spring.profiles.active=${joined}`;
  return ['--args', argsValue];
}

/** Shell-safe quoting for documentation / terminal display (Unix). */
export function formatBootRunCommandLine(params: {
  gradleWrapper: string;
  projectPath: string;
  activeProfiles: readonly string[];
}): string {
  const { gradleWrapper, projectPath, activeProfiles } = params;
  const task = `${projectPath}:bootRun`;
  const argList = buildBootRunArgumentList(activeProfiles);
  if (argList.length === 0) {
    return `${gradleWrapper} ${task}`;
  }
  const argsPayload = argList[1]!;
  const escaped = `'${argsPayload.replace(/'/g, `'\\''`)}'`;
  return `${gradleWrapper} ${task} --args=${escaped}`;
}

export function resolveGradleWrapperCommand(buildRoot: string): string {
  const normalized = buildRoot.replace(/\\/g, '/');
  return normalized === '' || normalized === '.' ? './gradlew' : `${normalized}/gradlew`;
}