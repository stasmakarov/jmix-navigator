import { describe, expect, it } from 'vitest';

import { ArgvUsageError, parseArgv } from '../src/parse-argv.js';

describe('parseArgv', () => {
  it('rejects --json and --md together', () => {
    expect(() => parseArgv(['--json', '--md', 'summary'])).toThrow(ArgvUsageError);
  });

  it('rejects unknown global flags', () => {
    expect(() => parseArgv(['--nope', 'summary'])).toThrow(ArgvUsageError);
  });

  it('parses global options before the command', () => {
    const parsed = parseArgv(['--root', '/tmp/proj', '--json', 'summary']);
    expect(parsed.command).toBe('summary');
    expect(parsed.root).toBe('/tmp/proj');
    expect(parsed.format).toBe('json');
  });
});