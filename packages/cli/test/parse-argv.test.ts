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

  it('parses global options after the command', () => {
    const parsed = parseArgv(['summary', '--json']);
    expect(parsed.command).toBe('summary');
    expect(parsed.format).toBe('json');
    expect(parsed.commandArgs).toEqual([]);
  });

  it('parses interleaved command and global options', () => {
    const parsed = parseArgv(['summary', '--root', '/tmp/proj', '--md']);
    expect(parsed.command).toBe('summary');
    expect(parsed.root).toBe('/tmp/proj');
    expect(parsed.format).toBe('md');
  });

  it('passes command-specific flags through commandArgs', () => {
    const parsed = parseArgv([
      '--root',
      '/tmp/proj',
      '--json',
      'find',
      'Ticket',
      '--kind',
      'view',
      '--limit',
      '10',
    ]);
    expect(parsed.command).toBe('find');
    expect(parsed.format).toBe('json');
    expect(parsed.commandArgs).toEqual(['Ticket', '--kind', 'view', '--limit', '10']);
  });
});