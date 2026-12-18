import { describe, expect, it } from 'vitest';

import {
  editorLineFromOneBased,
  normalizeRepoRelativeFile,
  toUriJoinSegments,
} from '../src/commands/open-at-location-utils.js';

describe('openAtLocation helpers', () => {
  it('clamps 1-based line to 0-based editor line', () => {
    expect(editorLineFromOneBased(1)).toBe(0);
    expect(editorLineFromOneBased(42)).toBe(41);
    expect(editorLineFromOneBased(0)).toBe(0);
    expect(editorLineFromOneBased(-3)).toBe(0);
  });

  it('normalizes Windows paths to POSIX segments for Uri.joinPath', () => {
    expect(normalizeRepoRelativeFile('com\\example\\Entity.java')).toBe(
      'com/example/Entity.java',
    );
    expect(toUriJoinSegments('src/main/java/Foo.java')).toEqual([
      'src',
      'main',
      'java',
      'Foo.java',
    ]);
  });
});
describe('openAtLocation path containment', () => {
  it('rejects parent traversal and drive-absolute paths', () => {
    expect(toUriJoinSegments('../../etc/passwd')).toEqual([]);
    expect(toUriJoinSegments('src/../../outside.txt')).toEqual([]);
    expect(toUriJoinSegments('C:\\Windows\\win.ini')).toEqual([]);
    expect(toUriJoinSegments('/etc/passwd')).toEqual(['etc', 'passwd']);
  });
});
