import { describe, expect, it } from 'vitest';

import { extractJavaFileFacts } from '../src/scanner/java/extract-file-facts.js';

describe('extractJavaFileFacts — EnumClass', () => {
  it('detects EnumClass with other implemented interfaces', () => {
    const src = `
package com.fix;
import io.jmix.core.metamodel.datatype.EnumClass;
import java.io.Serializable;
public enum Status implements Serializable, EnumClass<String> {
  ACTIVE("a"), INACTIVE("i");
  Status(String id) {}
}
`;
    const result = extractJavaFileFacts(src, 'Status.java', 'module:root');
    expect(result.enums).toHaveLength(1);
    expect(result.enums[0].fqn).toBe('com.fix.Status');
    expect(result.enums[0].idType).toBe('java.lang.String');
    expect(result.enumValues.map((v) => v.name)).toEqual(['ACTIVE', 'INACTIVE']);
    expect(result.enumValues[0].persistedId).toBe('a');
  });

  it('detects fully qualified EnumClass interface', () => {
    const src = `
package com.fix;
public enum Priority implements io.jmix.core.metamodel.datatype.EnumClass<Integer> {
  LOW(0);
  Priority(Integer id) {}
}
`;
    const result = extractJavaFileFacts(src, 'Priority.java', 'module:root');
    expect(result.enums[0].idType).toBe('java.lang.Integer');
    expect(result.enumValues[0].persistedId).toBe(0);
  });
});