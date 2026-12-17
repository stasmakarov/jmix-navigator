import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  attributeNodeId,
  entityNodeId,
  enumNodeId,
  gradleProjectPathToModuleName,
  moduleNodeId,
  viewNodeId,
  toPosixPath,
  toRepoRelativePath,
} from '../src/index.js';

describe('stable node ids', () => {
  it('formats deterministic ids', () => {
    expect(moduleNodeId('root')).toBe('module:root');
    expect(entityNodeId('com.example.Order')).toBe('entity:com.example.Order');
    expect(attributeNodeId('com.example.Order', 'amount')).toBe(
      'attribute:com.example.Order.amount',
    );
    expect(enumNodeId('com.example.Status')).toBe('enum:com.example.Status');
    expect(viewNodeId('Order.list')).toBe('view:Order.list');
  });

  it('maps Gradle project paths to module names', () => {
    expect(gradleProjectPathToModuleName(':')).toBe('root');
    expect(gradleProjectPathToModuleName(':app')).toBe('app');
    expect(gradleProjectPathToModuleName(':core:api')).toBe('core-api');
  });
});

describe('POSIX path normalization', () => {
  const repo = path.resolve('/workspace/repo');

  it('normalizes separators', () => {
    expect(toPosixPath('src\\main\\java')).toBe('src/main/java');
  });

  it('returns repo-relative POSIX paths', () => {
    const abs = path.join(repo, 'app', 'build.gradle');
    expect(toRepoRelativePath(abs, repo)).toBe('app/build.gradle');
  });
});