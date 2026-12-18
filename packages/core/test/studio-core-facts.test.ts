import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  groupDependenciesIntoAddOns,
  parseGradleDependencies,
  scanProject,
  createProjectSession,
} from '../src/index.js';
import { normalizeScanResult } from './normalize-scan-result.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

async function withSyntheticProject(fn: (root: string) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(path.join(os.tmpdir(), 'jmix-studio-facts-'));
  const root = path.join(parent, 'synthetic');
  await mkdir(root, { recursive: true });

  const settings = `rootProject.name = 'synthetic-app'\n`;
  const buildGradle = `
plugins { id 'io.jmix' version '2.7.0' }
java { toolchain { languageVersion = JavaLanguageVersion.of(17) } }

dependencies {
  implementation 'io.jmix.core:jmix-core-starter'
  implementation 'io.jmix.flowui:jmix-flowui-starter'
  implementation 'io.jmix.audit:jmix-audit-flowui-starter'
  implementation 'io.jmix.audit:jmix-audit-starter'
  implementation 'com.acme.widgets:jmix-widgets-starter'
  implementation 'com.acme.widgets:jmix-widgets-flowui-starter'
  implementation 'org.springframework.boot:spring-boot-starter-web'
  implementation 'com.google.guava:guava:33.0.0-jre'
}
`;
  await writeFile(path.join(root, 'settings.gradle'), settings);
  await writeFile(path.join(root, 'build.gradle'), buildGradle);
  await writeFile(path.join(root, 'gradle.properties'), 'org.gradle.jvmargs=-Xmx1g\n');

  const resDir = path.join(root, 'src/main/resources');
  await mkdir(resDir, { recursive: true });
  await writeFile(
    path.join(resDir, 'application.properties'),
    `main.datasource.url=jdbc:hsqldb:mem:main
jmix.core.additional-stores=archive
archive.datasource.url=jdbc:hsqldb:mem:archive
`,
  );

  const javaDir = path.join(root, 'src/main/java/com/synthetic/app');
  await mkdir(javaDir, { recursive: true });

  await writeFile(
    path.join(javaDir, 'SyntheticApplication.java'),
    `package com.synthetic.app;

import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.SpringApplication;

@SpringBootApplication
public class SyntheticApplication {
    public static void main(String[] args) { SpringApplication.run(SyntheticApplication.class, args); }
}
`,
  );

  await writeFile(
    path.join(javaDir, 'SyntheticSecurityConfiguration.java'),
    `package com.synthetic.app;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SyntheticSecurityConfiguration {
    @Bean SecurityFilterChain chain() { return null; }
}
`,
  );

  const entityDir = path.join(root, 'src/main/java/com/synthetic/entity');
  await mkdir(entityDir, { recursive: true });
  await writeFile(
    path.join(entityDir, 'Order.java'),
    `package com.synthetic.entity;

import io.jmix.core.metamodel.annotation.JmixEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

@JmixEntity
@Entity
@Table(name = "SYN_ORDER")
public class Order {
    @Id
    private UUID id;
}
`,
  );

  const repoDir = path.join(root, 'src/main/java/com/synthetic/repo');
  await mkdir(repoDir, { recursive: true });
  await writeFile(
    path.join(repoDir, 'OrderRepository.java'),
    `package com.synthetic.repo;

import com.synthetic.entity.Order;
import io.jmix.core.repository.JmixDataRepository;
import java.util.UUID;

public interface OrderRepository extends JmixDataRepository<Order, UUID> {
}
`,
  );

  const uiDir = path.join(root, 'src/main/java/com/synthetic/ui');
  await mkdir(uiDir, { recursive: true });
  await writeFile(
    path.join(uiDir, 'OrderSummaryFragment.java'),
    `package com.synthetic.ui;

import io.jmix.flowui.fragment.Fragment;
import io.jmix.flowui.fragment.FragmentDescriptor;

@FragmentDescriptor("order-summary-fragment.xml")
public class OrderSummaryFragment extends Fragment<com.vaadin.flow.component.orderedlayout.VerticalLayout> {
}
`,
  );

  const viewRes = path.join(resDir, 'com/synthetic/ui');
  await mkdir(viewRes, { recursive: true });
  await writeFile(
    path.join(viewRes, 'order-summary-fragment.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>
<fragment xmlns="http://jmix.io/schema/flowui/fragment">
    <layout/>
</fragment>
`,
  );

  await writeFile(
    path.join(javaDir, 'OrderApiController.java'),
    `package com.synthetic.app;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/orders")
public class OrderApiController {
    @GetMapping public String list() { return "ok"; }
    @PostMapping("/submit") public void submit() {}
}
`,
  );

  await writeFile(
    path.join(javaDir, 'OrderService.java'),
    `package com.synthetic.app;

import com.synthetic.entity.Order;
import org.springframework.stereotype.Service;

@Service
public class OrderService {
    public void handle(Order order) {}
}
`,
  );

  const themeDir = path.join(root, 'src/main/frontend/themes/synth-theme');
  await mkdir(themeDir, { recursive: true });
  await writeFile(path.join(themeDir, 'styles.css'), '.root { color: red; }\n');

  await writeFile(path.join(root, 'Dockerfile'), 'FROM eclipse-temurin:17\n');
  await writeFile(
    path.join(root, 'app.service'),
    '[Unit]\nDescription=Synthetic app\n',
  );

  const deployDir = path.join(root, 'deploy');
  await mkdir(deployDir, { recursive: true });
  await writeFile(path.join(deployDir, 'app.service'), '[Service]\n');

  const k8sDir = path.join(root, 'k8s');
  await mkdir(k8sDir, { recursive: true });
  await writeFile(
    path.join(k8sDir, 'deployment.yaml'),
    'apiVersion: apps/v1\nkind: Deployment\n',
  );
  await writeFile(path.join(deployDir, 'README.md'), 'not collected\n');

  try {
    await fn(root);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
}

describe('studio core facts v0.3', () => {
  it('groups Jmix and third-party add-ons and excludes generic libraries', () => {
    const gradle = `
dependencies {
  implementation 'io.jmix.core:jmix-core-starter'
  implementation 'io.jmix.flowui:jmix-flowui-starter'
  implementation 'io.jmix.flowui:jmix-flowui-rest-starter'
  implementation 'com.acme.widgets:jmix-widgets-starter'
  implementation 'com.acme.widgets:jmix-widgets-flowui-starter'
  implementation 'org.springframework.boot:spring-boot-starter-web'
  implementation 'com.google.guava:guava:33.0.0-jre'
}`;
    const raw = parseGradleDependencies(gradle, 'build.gradle', (file, text, index) => ({
      file,
      line: text.slice(0, index).split('\n').length,
      confidence: 'explicit',
    }));
    const addOns = groupDependenciesIntoAddOns(raw);
    const keys = addOns.map((a) => a.key).sort();
    expect(keys).toContain('core');
    expect(keys).toContain('flowui');
    expect(keys).toContain('com.acme.widgets:widgets');
    expect(keys.some((k) => k.includes('spring'))).toBe(false);
    expect(keys.some((k) => k.includes('guava'))).toBe(false);

    const flowui = addOns.find((a) => a.key === 'flowui');
    expect(flowui?.kind).toBe('framework');
    expect(flowui?.artifacts.map((x) => x.variant).sort()).toEqual(['core', 'rest']);

    const widgets = addOns.find((a) => a.key === 'com.acme.widgets:widgets');
    expect(widgets?.kind).toBe('third-party');
    expect(widgets?.artifacts.length).toBe(2);
  });

  it('maps version-like third-party variant labels to core', () => {
    const raw = [
      {
        coordinate: 'com.vendor:jmix-widgets-starter:1.5.0',
        provenance: { file: 'build.gradle', line: 3, confidence: 'explicit' as const },
      },
    ];
    const addOns = groupDependenciesIntoAddOns(raw);
    expect(addOns).toHaveLength(1);
    expect(addOns[0]?.artifacts[0]?.variant).toBe('core');
  });

  it('discovers repositories, fragments, beans, endpoints, and project structure files', async () => {
    await withSyntheticProject(async (root) => {
      const result = await scanProject(root);
      expect(result.schemaVersion).toBe('0.3.0');

      const audit = result.projectProperties?.addOns.find((a) => a.key === 'audit');
      expect(audit?.displayName).toBe('Audit');
      expect(audit?.artifacts.some((a) => a.variant === 'flowui')).toBe(true);

      const repo = result.dataRepositories.find((r) => r.name === 'OrderRepository');
      expect(repo?.entityClassName).toBe('Order');
      expect(repo?.entityId).toBeDefined();
      expect(result.entities.some((e) => e.entityName.includes('Order'))).toBe(true);

      const fragment = result.fragments.find((f) => f.name === 'OrderSummaryFragment');
      expect(fragment?.descriptorPath).toMatch(/order-summary-fragment\.xml$/);

      const appBean = result.beans.find((b) => b.stereotype === 'application');
      expect(appBean?.fqn).toContain('SyntheticApplication');

      const service = result.beans.find((b) => b.stereotype === 'service');
      expect(service?.referencedEntityIds.length).toBeGreaterThan(0);

      const endpoint = result.endpoints.find((e) => e.name === 'OrderApiController');
      expect(endpoint?.basePath).toBe('/api/orders');
      expect(endpoint?.routes.some((r) => r.httpMethod === 'GET')).toBe(true);
      expect(endpoint?.routes.some((r) => r.path === '/submit')).toBe(true);
      const getRoute = endpoint?.routes.find((r) => r.httpMethod === 'GET');
      expect(getRoute?.returnType).toBe('String');

      expect(result.buildScripts.some((f) => f.path.endsWith('build.gradle'))).toBe(true);
      expect(result.configurationFiles.some((f) => f.path.endsWith('application.properties'))).toBe(
        true,
      );
      expect(
        result.configurationFiles.some((f) => f.path.endsWith('SyntheticApplication.java')),
      ).toBe(true);
      expect(result.styleFiles.some((f) => f.group === 'synth-theme')).toBe(true);
      expect(result.deploymentFiles.some((f) => f.path.endsWith('Dockerfile'))).toBe(true);
      expect(
        result.deploymentFiles.some((f) => f.path.replace(/\\/g, '/').endsWith('app.service')),
      ).toBe(true);
      expect(
        result.deploymentFiles.some((f) => f.path.replace(/\\/g, '/').endsWith('deploy/app.service')),
      ).toBe(true);
      expect(
        result.deploymentFiles.some((f) => f.path.replace(/\\/g, '/').endsWith('k8s/deployment.yaml')),
      ).toBe(true);
      expect(
        result.deploymentFiles.some((f) => f.path.includes('README.md')),
      ).toBe(false);

      expect(
        result.gaps.some(
          (g) =>
            g.kind === 'parse-error' &&
            g.path?.includes('order-summary-fragment.xml'),
        ),
      ).toBe(false);

      const stores = result.dataStores.map((s) => s.name).sort();
      expect(stores).toEqual(['archive', 'main']);
      expect(result.dataStores.find((s) => s.name === 'main')?.displayName).toBe('Main Data Store');
    });
  });

  it('maintains cold vs incremental equivalence for synthetic project', async () => {
    await withSyntheticProject(async (root) => {
      const cold = normalizeScanResult(await scanProject(root));
      const session = await createProjectSession(root);
      expect(normalizeScanResult(session.getResult())).toEqual(cold);

      const apiPath = path.join(root, 'src/main/java/com/synthetic/app/OrderApiController.java');
      const text = await import('node:fs/promises').then((fs) => fs.readFile(apiPath, 'utf8'));
      await writeFile(apiPath, text.replace('/api/orders', '/api/v2/orders'), 'utf8');
      const inc = normalizeScanResult(await session.updateFile(apiPath));
      const cold2 = normalizeScanResult(await scanProject(root));
      expect(inc).toEqual(cold2);

      await writeFile(
        path.join(root, 'build.gradle'),
        (await import('node:fs/promises').then((fs) => fs.readFile(path.join(root, 'build.gradle'), 'utf8'))) +
          "\n// touched\n",
        'utf8',
      );
      const incGradle = normalizeScanResult(
        await session.updateFile(path.join(root, 'build.gradle')),
      );
      const cold3 = normalizeScanResult(await scanProject(root));
      expect(incGradle).toEqual(cold3);
    });
  });

  it('keeps incremental equivalence on composite e2e fixture', async () => {
    const source = path.join(FIXTURES, 'jmix-composite-e2e');
    const parent = await mkdtemp(path.join(os.tmpdir(), 'jmix-studio-inc-'));
    const root = path.join(parent, 'project');
    await cp(source, root, { recursive: true });
    try {
      const cold = normalizeScanResult(await scanProject(root));
      const session = await createProjectSession(root);
      expect(normalizeScanResult(session.getResult())).toEqual(cold);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
});