import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { formatProjectPropertiesMarkdown } from '../src/context/format-project-properties.js';

async function withMinimalProject(fn: (root: string) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'jmix-props-md-'));
  const root = path.join(parent, 'synthetic');
  await mkdir(root, { recursive: true });

  await writeFile(path.join(root, 'settings.gradle'), "rootProject.name = 'props-md'\n");
  await writeFile(
    path.join(root, 'build.gradle'),
    `
plugins { id 'io.jmix' version '2.7.0' }
dependencies {
  implementation 'io.jmix.core:jmix-core-starter'
  implementation 'io.jmix.audit:jmix-audit-starter'
  implementation 'io.jmix.audit:jmix-audit-flowui-starter'
}
`,
  );
  await mkdir(path.join(root, 'src/main/resources'), { recursive: true });
  await writeFile(
    path.join(root, 'src/main/resources/application.properties'),
    'main.datasource.url=jdbc:hsqldb:mem:main\n',
  );
  await mkdir(path.join(root, 'src/main/java/com/synthetic/app'), { recursive: true });
  await writeFile(
    path.join(root, 'src/main/java/com/synthetic/app/SyntheticApplication.java'),
    `package com.synthetic.app;
import org.springframework.boot.autoconfigure.SpringBootApplication;
@SpringBootApplication
public class SyntheticApplication {}
`,
  );

  try {
    await fn(root);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}

describe('formatProjectPropertiesMarkdown', () => {
  it('lists logical add-ons with variants instead of raw jmixDependencies', async () => {
    await withMinimalProject(async (root) => {
      const result = await scanProject(root);
      const md = formatProjectPropertiesMarkdown(result);

      expect(md).toContain('## Jmix add-ons / dependencies');
      expect(md).toContain('**Audit**');
      expect(md).toMatch(/jmix-audit-flowui-starter/);
      expect(md).toMatch(/jmix-audit-starter/);
      expect(md).not.toMatch(/^- io\.jmix\.audit:jmix-audit-starter/m);
    });
  });
});