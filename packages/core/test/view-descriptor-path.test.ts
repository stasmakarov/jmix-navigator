import { describe, expect, it } from 'vitest';

import {
  packageFromJavaFile,
  pickExistingDescriptorPath,
  resolveDescriptorCandidates,
} from '../src/scanner/view/descriptor-path.js';

describe('resolveDescriptorCandidates', () => {
  const moduleDir = 'app/core';

  it('resolves basename relative to controller package', () => {
    expect(
      resolveDescriptorCandidates('com.fixture.view', moduleDir, 'order-list-view.xml'),
    ).toEqual(['app/core/src/main/resources/com/fixture/view/order-list-view.xml']);
  });

  it('resolves subdirectory relative to controller package', () => {
    expect(resolveDescriptorCandidates('com.fixture.view', moduleDir, 'sub/detail.xml')).toEqual([
      'app/core/src/main/resources/com/fixture/view/sub/detail.xml',
    ]);
  });

  it('resolves classpath-style paths with or without leading slash', () => {
    expect(
      resolveDescriptorCandidates('com.fixture.view', moduleDir, '/com/foo/view.xml'),
    ).toEqual(['app/core/src/main/resources/com/foo/view.xml']);
    expect(resolveDescriptorCandidates('com.fixture.view', moduleDir, 'com/foo/view.xml')).toEqual([
      'app/core/src/main/resources/com/foo/view.xml',
    ]);
  });
});

describe('packageFromJavaFile', () => {
  it('derives package from standard source path', () => {
    expect(packageFromJavaFile('core/src/main/java/com/fixture/view/OrderListView.java')).toBe(
      'com.fixture.view',
    );
  });
});

describe('pickExistingDescriptorPath', () => {
  it('matches discovered view XML paths', () => {
    const views = new Set(['core/src/main/resources/com/fixture/view/order-list-view.xml']);
    const xml = new Set<string>();
    const picked = pickExistingDescriptorPath(
      ['core/src/main/resources/com/fixture/view/order-list-view.xml'],
      views,
      xml,
    );
    expect(picked).toBe('core/src/main/resources/com/fixture/view/order-list-view.xml');
  });
});