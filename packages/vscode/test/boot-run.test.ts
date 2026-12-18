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
    expect(resolveGradleWrapperCommand('.')).toBe('./gradlew');
    expect(resolveGradleWrapperCommand('nested')).toBe('nested/gradlew');
  });
});