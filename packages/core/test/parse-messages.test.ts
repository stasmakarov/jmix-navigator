import { describe, expect, it } from 'vitest';

import { messageBundleNodeId } from '../src/model/index.js';
import { parseMessagePropertiesFile } from '../src/scanner/properties/parse-messages.js';

const MODULE = 'module:test';

describe('parseMessagePropertiesFile', () => {
  it('parses separators, comments, continuations, and unicode escapes with line numbers', () => {
    const bundleId = messageBundleNodeId(MODULE, 'messages', '');
    const source = `# comment
! bang
ignored=value
key1=value1
key:colon
multi=part1\\
part2
uni=\\u0041BC
`;
    const { entries } = parseMessagePropertiesFile(
      source,
      'src/main/resources/messages.properties',
      MODULE,
      bundleId,
      '',
      'com.example',
    );
    const byKey = Object.fromEntries(entries.map((e) => [e.key, e]));
    expect(byKey.key1.line).toBe(4);
    expect(byKey.key1.value).toBe('value1');
    expect(byKey.key.value).toBe('colon');
    expect(byKey.multi.value).toBe('part1part2');
    expect(byKey.uni.value).toBe('ABC');
  });
});