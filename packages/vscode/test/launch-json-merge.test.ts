import { describe, expect, it } from 'vitest';

import {
  LAUNCH_NAME_PREFIX,
  mergeSpringLaunchIntoLaunchJson,
  parseLaunchJsonContent,
} from '../src/spring-config/launch-json-merge.js';

describe('launch.json merge', () => {
  it('creates launch.json from empty content', () => {
    const merged = mergeSpringLaunchIntoLaunchJson(undefined, { name: '', profiles: ['dev'] });
    expect(merged.ok).toBe(true);
    if (!merged.ok) {
      return;
    }
    expect(merged.changed).toBe(true);
    expect(merged.content).toContain(LAUNCH_NAME_PREFIX);
    expect(merged.content).toContain('--spring.profiles.active=dev');
  });

  it('preserves unrelated configurations', () => {
    const raw = `{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "name": "User Node",
      "request": "launch",
      "program": "app.js"
    }
  ]
}`;
    const merged = mergeSpringLaunchIntoLaunchJson(raw, { name: '', profiles: ['prod'] });
    expect(merged.ok).toBe(true);
    if (!merged.ok) {
      return;
    }
    expect(merged.content).toContain('User Node');
    expect(merged.content).toContain('app.js');
    const parsed = parseLaunchJsonContent(merged.content);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.configurations).toHaveLength(2);
  });

  it('is idempotent when merging the same entry twice', () => {
    const first = mergeSpringLaunchIntoLaunchJson('{}', { name: '', profiles: ['dev', 'test'] });
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }
    const second = mergeSpringLaunchIntoLaunchJson(first.content, {
      name: '',
      profiles: ['dev', 'test'],
    });
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    expect(second.changed).toBe(false);
  });

  it('reports parse errors for malformed JSONC', () => {
    const parsed = parseLaunchJsonContent('{ broken');
    expect(parsed.ok).toBe(false);
  });

  it('rejects non-array configurations', () => {
    const parsed = parseLaunchJsonContent('{"configurations": "nope"}');
    expect(parsed.ok).toBe(false);
  });
});