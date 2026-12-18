import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildByTypeTree } from '../src/tree/build-by-type-tree.js';
import { buildByFeatureTree } from '../src/tree/build-by-feature-tree.js';
import { ROOT_ID } from '../src/tree/tree-helpers.js';

function childLabels(
  model: ReturnType<typeof buildByTypeTree>,
  parentId: string,
): string[] {
  return (model.childrenByParentId.get(parentId) ?? []).map((n) => n.label);
}

async function withSyntheticTreeProject(fn: (root: string) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'jmix-tree-synth-'));
  const root = path.join(parent, 'synthetic');
  await mkdir(root, { recursive: true });

  await writeFile(
    path.join(root, 'settings.gradle'),
    "rootProject.name = 'synthetic-app'\n",
  );
  await writeFile(
    path.join(root, 'build.gradle'),
    `
plugins { id 'io.jmix' version '2.7.0' }
dependencies {
  implementation 'io.jmix.core:jmix-core-starter'
  implementation 'io.jmix.audit:jmix-audit-starter'
}
`,
  );

  const resDir = path.join(root, 'src/main/resources');
  await mkdir(resDir, { recursive: true });
  await writeFile(path.join(resDir, 'application.properties'), 'main.datasource.url=jdbc:hsqldb:mem:main\n');

  const javaDir = path.join(root, 'src/main/java/com/synthetic/app');
  await mkdir(javaDir, { recursive: true });
  await writeFile(
    path.join(javaDir, 'SyntheticApplication.java'),
    `package com.synthetic.app;
import org.springframework.boot.autoconfigure.SpringBootApplication;
@SpringBootApplication
public class SyntheticApplication {}
`,
  );
  await writeFile(
    path.join(javaDir, 'PublicApiController.java'),
    `package com.synthetic.app;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/public")
public class PublicApiController {
  @PostMapping("/auth/token")
  public ResponseEntity<?> token() { return null; }
  @GetMapping("/build-info")
  public Map<String, String> buildInfo() { return Map.of(); }
}
`,
  );

  await writeFile(path.join(root, 'Dockerfile'), 'FROM eclipse-temurin:17\n');

  try {
    await fn(root);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}

describe('Studio-aligned by-type tree', () => {
  it('orders top-level sections like Jmix Studio tool window', async () => {
    await withSyntheticTreeProject(async (root) => {
      const result = await scanProject(root);
      const model = buildByTypeTree(result);
      const underRoot = childLabels(model, ROOT_ID);

      expect(underRoot).toEqual([
        'Project Properties',
        'Build Scripts',
        'Configuration',
        'Add-ons',
        'Data Stores',
        'Data Model',
        'User Interface',
        'Beans',
        'Security',
        'Endpoints',
        'Deployment',
      ]);

      const propsChildren = childLabels(model, 'section:project-properties');
      expect(propsChildren.some((l) => l.startsWith('Add-ons'))).toBe(false);

      expect(childLabels(model, 'section:data-model')).toEqual([
        'Entities',
        'Enumerations',
        'Data Repositories',
      ]);
      expect(childLabels(model, 'section:user-interface')).toEqual(
        expect.arrayContaining(['Views', 'Fragments', 'Styles', 'Message Bundle', 'Main Menu']),
      );
    });
  });

  it('groups add-ons by display name with variant description', async () => {
    await withSyntheticTreeProject(async (root) => {
      const result = await scanProject(root);
      const model = buildByTypeTree(result);
      const addOns = model.childrenByParentId.get('section:addons') ?? [];
      const audit = addOns.find((n) => n.label === 'Audit');
      expect(audit?.description).toBe('core');
    });
  });

  it('nests HTTP routes by path segment with return types', async () => {
    await withSyntheticTreeProject(async (root) => {
      const result = await scanProject(root);
      const model = buildByTypeTree(result);
      const underEndpoints = childLabels(model, 'section:endpoints');
      expect(underEndpoints).toContain('HTTP /public');

      const publicId = 'section:endpoints/http:public';
      const underPublic = childLabels(model, publicId);
      expect(underPublic.some((l) => l === '/auth/token' || l === '/build-info')).toBe(true);

      const routeNode = (model.childrenByParentId.get(publicId) ?? []).find(
        (n) => n.kind === 'route',
      );
      expect(routeNode?.description).toMatch(/POST|GET/);
      expect(routeNode?.description).toMatch(/ResponseEntity|Map/);
    });
  });

  it('places unlinked infrastructure under Shared / Unbound in feature mode', async () => {
    await withSyntheticTreeProject(async (root) => {
      const result = await scanProject(root);
      const model = buildByFeatureTree(result);
      const shared = childLabels(model, 'section:shared-unbound');
      expect(shared).toEqual(
        expect.arrayContaining(['Build Scripts', 'Configuration', 'Add-ons', 'Endpoints']),
      );
    });
  });
});