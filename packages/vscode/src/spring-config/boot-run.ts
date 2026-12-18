/**
 * Build Gradle bootRun command lines for Spring profile activation.
 *
 * The command is typed into an integrated terminal (shell), so every dynamic
 * part is validated against a strict allow-list and quoted per shell family.
 */

export type ShellKind = 'posix' | 'cmd' | 'powershell';

/** Boot profile names: letters, digits, `.`, `_`, `-` (no expressions, no shell metacharacters). */
const PROFILE_NAME_RE = /^[A-Za-z0-9._-]+$/;
/** Gradle project path: `:`, `:app`, `:core:api`. */
const PROJECT_PATH_RE = /^:(?:[A-Za-z0-9_.-]+(?::[A-Za-z0-9_.-]+)*)?$/;
/** Repo-relative POSIX build root. */
const BUILD_ROOT_RE = /^[A-Za-z0-9._ -]+(?:\/[A-Za-z0-9._ -]+)*$/;

export function isSafeProfileName(name: string): boolean {
  return PROFILE_NAME_RE.test(name);
}

export function buildBootRunArgumentList(activeProfiles: readonly string[]): string[] {
  if (activeProfiles.length === 0) {
    return [];
  }
  return ['--args', `--spring.profiles.active=${activeProfiles.join(',')}`];
}

/** Gradle task for a module: root `:` → `bootRun`, `:app` → `:app:bootRun`. */
export function bootRunTaskForProjectPath(projectPath: string): string {
  const p = projectPath.trim();
  if (!PROJECT_PATH_RE.test(p)) {
    throw new Error(`Unsupported Gradle project path: ${p}`);
  }
  return p === ':' ? 'bootRun' : `${p}:bootRun`;
}

export function resolveGradleWrapperCommand(
  buildRoot: string,
  platform: NodeJS.Platform | string = process.platform,
): string {
  const normalized = buildRoot.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
  const windows = platform === 'win32';
  if (normalized === '' || normalized === '.') {
    return windows ? '.\\gradlew.bat' : './gradlew';
  }
  if (!BUILD_ROOT_RE.test(normalized) || normalized.split('/').includes('..')) {
    throw new Error(`Unsupported Gradle build root: ${buildRoot}`);
  }
  return windows
    ? `${normalized.replace(/\//g, '\\')}\\gradlew.bat`
    : `${normalized}/gradlew`;
}

function quoteArg(value: string, shell: ShellKind): string {
  if (shell === 'powershell') {
    return `'${value.replace(/'/g, "''")}'`;
  }
  if (shell === 'cmd') {
    // Validated values contain no cmd metacharacters; quote only when needed.
    return /\s/.test(value) ? `"${value}"` : value;
  }
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export interface BootRunCommandParams {
  gradleWrapper: string;
  projectPath: string;
  activeProfiles: readonly string[];
  shell?: ShellKind;
}

/**
 * Shell command line for the terminal. Throws when a profile name or project
 * path contains characters outside the allow-list.
 */
export function formatBootRunCommandLine(params: BootRunCommandParams): string {
  const shell = params.shell ?? 'posix';
  for (const p of params.activeProfiles) {
    if (!isSafeProfileName(p)) {
      throw new Error(`Unsupported profile name: ${p}`);
    }
  }
  const task = bootRunTaskForProjectPath(params.projectPath);
  let wrapper = params.gradleWrapper;
  if (/[\s]/.test(wrapper) || shell === 'powershell') {
    wrapper = quoteArg(wrapper, shell);
    if (shell === 'powershell') {
      wrapper = `& ${wrapper}`;
    }
  }
  const argList = buildBootRunArgumentList(params.activeProfiles);
  if (argList.length === 0) {
    return `${wrapper} ${task}`;
  }
  return `${wrapper} ${task} --args=${quoteArg(argList[1]!, shell)}`;
}

/** Best-effort shell family for the integrated terminal. */
export function detectShellKind(
  platform: NodeJS.Platform | string,
  terminalShellPath: string | undefined,
): ShellKind {
  if (platform !== 'win32') {
    return 'posix';
  }
  const base = (terminalShellPath ?? '').replace(/\\/g, '/').split('/').pop()?.toLowerCase() ?? '';
  if (base.includes('bash') || base.includes('zsh') || base === 'sh.exe' || base.includes('git')) {
    return 'posix';
  }
  if (base === 'cmd.exe' || base === 'cmd') {
    return 'cmd';
  }
  // VS Code on Windows defaults to PowerShell.
  return 'powershell';
}
