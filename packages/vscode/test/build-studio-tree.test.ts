import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildByTypeTree } from '../src/tree/build-by-type-tree.js';
import { buildByFeatureTree } from '../src/tree/build-by-feature-tree.js';
import { ROOT_ID } from '../src/tree/tree-helpers.js';
import type { TreeNode } from '../src/tree/types.js';

function childLabels(
  model: ReturnType<typeof buildByTypeTree>,
  parentId: string,
): string[] {
  return (model.childrenByParentId.get(parentId) ?? []).map((n) => n.label);
}

function childNodes(
  model: ReturnType<typeof buildByTypeTree>,
  parentId: string,
): TreeNode[] {
  return model.childrenByParentId.get(parentId) ?? [];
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
  implementation 'io.jmix.audit:jmix-audit-flowui-starter'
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
    path.join(javaDir, 'PublicAppController.java'),
    `package com.synthetic.app;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/public/app")
public class PublicAppController {
  @PostMapping("/auth/token")
  public ResponseEntity<?> token() { return null; }
  @GetMapping("/build-info")
  public Map<String, String> buildInfo() { return Map.of(); }
}
`,
  );
  await writeFile(
    path.join(javaDir, 'PublicCtaController.java'),
    `package com.synthetic.app;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
@RestController
public class PublicCtaController {
  @GetMapping("/public/cta/{attemptId}")
  public ResponseEntity<?> attempt(@PathVariable String attemptId) { return null; }
}
`,
  );
  await writeFile(
    path.join(javaDir, 'PublicV1Controller.java'),
    `package com.synthetic.app;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/public/v1")
public class PublicV1Controller {
  @GetMapping
  public String version() { return "v1"; }
}
`,
  );

  await writeFile(path.join(root, 'Dockerfile'), 'FROM eclipse-temurin:17\n');

  const deployDir = path.join(root, 'deploy');
  await mkdir(deployDir, { recursive: true });
  await writeFile(path.join(deployDir, 'ingress.yaml'), 'kind: Ingress\n');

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
      expect(audit?.description).toBe('core, flowui');
    });
  });

  it('nests HTTP routes by controller base path with Studio leaf labels', async () => {
    await withSyntheticTreeProject(async (root) => {
      const result = await scanProject(root);
      const model = buildByTypeTree(result);

      const publicId = 'section:endpoints/http:public';
      expect(childLabels(model, 'section:endpoints')).toContain('HTTP /public');
      expect(childLabels(model, publicId)).toEqual(
        expect.arrayContaining(['HTTP /app', 'HTTP /v1']),
      );

      const appId = `${publicId}/http:app`;
      const appRoutes = childNodes(model, appId);
      const postToken = appRoutes.find((n) => n.label === 'POST /auth/token');
      const getBuildInfo = appRoutes.find((n) => n.label === 'GET /build-info');
      expect(postToken).toBeDefined();
      expect(getBuildInfo).toBeDefined();
      expect(postToken?.description).toBe(': ResponseEntity<?>');
      expect(getBuildInfo?.description).toBe(': Map<String, String>');
    });
  });

  it('splits method path segments when the controller has no class-level base path', async () => {
    await withSyntheticTreeProject(async (root) => {
      const result = await scanProject(root);
      const model = buildByTypeTree(result);

      const publicId = 'section:endpoints/http:public';
      const ctaId = `${publicId}/http:cta`;
      expect(childLabels(model, 'section:endpoints')).toContain('HTTP /public');
      expect(childLabels(model, publicId)).toContain('HTTP /cta');

      const ctaRoutes = childNodes(model, ctaId);
      const getAttempt = ctaRoutes.find((n) => n.label === 'GET /{attemptId}');
      expect(getAttempt).toBeDefined();
      expect(getAttempt?.description).toBe(': ResponseEntity<?>');
    });
  });

  it('lists deploy and k8s files under Deployment → Servers', async () => {
    await withSyntheticTreeProject(async (root) => {
      const result = await scanProject(root);
      const model = buildByTypeTree(result);
      expect(childLabels(model, 'section:deployment')).toContain('Docker');
      expect(childLabels(model, 'section:deployment')).toContain('Servers');
      const serverLabels = childLabels(model, 'section:deployment:servers');
      expect(serverLabels.some((l) => l === 'ingress.yaml')).toBe(true);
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