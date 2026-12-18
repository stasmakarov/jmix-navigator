import { describe, expect, it } from 'vitest';

import {
  buildBootRunArgumentList,
  formatBootRunCommandLine,
  resolveGradleWrapperCommand,
} from '../src/spring-config/boot-run.js';

describe('bootRun args', () => {
  it('omits --args when profile list is empty', () => {
    expect(buildBootRunArgumentList([])).toEqual([]);
  });

  it('passes a single --args token with comma-separated profiles', () => {
    expect(buildBootRunArgumentList(['dev', 'test'])).toEqual([
      '--args',
      '--spring.profiles.active=dev,test',
    ]);
  });

  it('quotes profile args for shell display', () => {
    const line = formatBootRunCommandLine({
      gradleWrapper: './gradlew',
      projectPath: ':app',
      activeProfiles: ['dev', 'test'],
    });
    expect(line).toBe(
      "./gradlew :app:bootRun --args='--spring.profiles.active=dev,test'",
    );
  });

  it('resolves gradle wrapper relative to build root', () => {
    expect(resolveGradleWrapperCommand('.', 'linux')).toBe('./gradlew');
    expect(resolveGradleWrapperCommand('nested', 'linux')).toBe('nested/gradlew');
    expect(resolveGradleWrapperCommand('.', 'darwin')).toBe('./gradlew');
    expect(resolveGradleWrapperCommand('.', 'win32')).toBe('.\\gradlew.bat');
    expect(resolveGradleWrapperCommand('nested', 'win32')).toBe('nested\\gradlew.bat');
  });
});
import {
  bootRunTaskForProjectPath,
  detectShellKind,
} from '../src/spring-config/boot-run.js';

describe('bootRun command safety', () => {
  it('uses bootRun (not ::bootRun) for the root project', () => {
    expect(bootRunTaskForProjectPath(':')).toBe('bootRun');
    expect(bootRunTaskForProjectPath(':app')).toBe(':app:bootRun');
    expect(
      formatBootRunCommandLine({ gradleWrapper: './gradlew', projectPath: ':', activeProfiles: ['dev'] }),
    ).toBe("./gradlew bootRun --args='--spring.profiles.active=dev'");
  });

  it('rejects profile names and project paths with shell metacharacters', () => {
    expect(() =>
      formatBootRunCommandLine({
        gradleWrapper: './gradlew',
        projectPath: ':',
        activeProfiles: ["dev'; rm -rf ~; '"],
      }),
    ).toThrow();
    expect(() => bootRunTaskForProjectPath(':app; echo x')).toThrow();
  });

  it('uses gradlew.bat and shell-specific quoting on Windows', () => {
    expect(resolveGradleWrapperCommand('.', 'win32')).toBe('.\\gradlew.bat');
    expect(resolveGradleWrapperCommand('nested', 'win32')).toBe('nested\\gradlew.bat');
    expect(
      formatBootRunCommandLine({
        gradleWrapper: '.\\gradlew.bat',
        projectPath: ':',
        activeProfiles: ['prod'],
        shell: 'powershell',
      }),
    ).toBe("& '.\\gradlew.bat' bootRun --args='--spring.profiles.active=prod'");
    expect(detectShellKind('win32', 'C:\\Windows\\System32\\cmd.exe')).toBe('cmd');
    expect(detectShellKind('win32', undefined)).toBe('powershell');
    expect(detectShellKind('linux', '/bin/bash')).toBe('posix');
  });
});
