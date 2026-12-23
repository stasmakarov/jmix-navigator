import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildServicesIndex, getServiceContext, scanProject } from '../src/index.js';

function assertNoAbsolutePaths(value: unknown, seen = new Set<unknown>()): void {
  if (value === null || value === undefined) {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  if (typeof value === 'string') {
    expect(path.isAbsolute(value)).toBe(false);
    expect(value).not.toMatch(/^[A-Za-z]:\\/);
    return;
  }
  if (Array.isArray(value)) {
    seen.add(value);
    for (const item of value) {
      assertNoAbsolutePaths(item, seen);
    }
    return;
  }
  if (typeof value === 'object') {
    seen.add(value);
    for (const v of Object.values(value as Record<string, unknown>)) {
      assertNoAbsolutePaths(v, seen);
    }
  }
}

const BUILD_GRADLE = `
plugins {
    id 'io.jmix' version '3.0.2'
    id 'java'
}
java { toolchain { languageVersion = JavaLanguageVersion.of(21) } }
repositories {
    mavenCentral()
    maven { url 'https://nexus.jmix.io/repository/public' }
}
dependencies { implementation 'io.jmix.flowui:jmix-flowui-starter' }
`;

async function createServicesFixture(): Promise<{ root: string; cleanup: () => void }> {
  const root = mkdtempSync(path.join(os.tmpdir(), 'jn-services-'));
  const javaDir = path.join(root, 'src/main/java/com/svcbench');
  mkdirSync(javaDir, { recursive: true });
  writeFileSync(path.join(root, 'settings.gradle'), "rootProject.name = 'services-fixture'\n");
  writeFileSync(path.join(root, 'build.gradle'), BUILD_GRADLE);

  writeFileSync(
    path.join(javaDir, 'Greeter.java'),
    `package com.svcbench;
public interface Greeter { String greet(); }
`,
  );
  writeFileSync(
    path.join(javaDir, 'GreeterAlpha.java'),
    `package com.svcbench;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
@Service("greeterAlpha")
public class GreeterAlpha implements Greeter {
  public String greet() { return "alpha"; }
}
`,
  );
  writeFileSync(
    path.join(javaDir, 'GreeterBeta.java'),
    `package com.svcbench;
import org.springframework.stereotype.Service;
@Service
public class GreeterBeta implements Greeter {
  public String greet() { return "beta"; }
}
`,
  );
  writeFileSync(
    path.join(javaDir, 'ConsumerService.java'),
    `package com.svcbench;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
@Service
public class ConsumerService {
  private final Greeter constructorGreeter;
  @Autowired private Greeter fieldGreeter;
  private Greeter setterGreeter;
  @Autowired
  @Qualifier("greeterAlpha")
  public ConsumerService(Greeter constructorGreeter) {
    this.constructorGreeter = constructorGreeter;
  }
  @Autowired
  public void setSetterGreeter(@org.springframework.beans.factory.annotation.Qualifier("greeterBeta") Greeter g) {
    this.setterGreeter = g;
  }
}
`,
  );
  writeFileSync(
    path.join(javaDir, 'BenchListView.java'),
    `package com.svcbench;
import com.vaadin.flow.router.Route;
import io.jmix.flowui.view.StandardListView;
import io.jmix.flowui.view.ViewController;
import org.springframework.beans.factory.annotation.Autowired;
@Route("bench")
@ViewController("Bench.list")
public class BenchListView extends StandardListView<String> {
  @Autowired
  GreeterAlpha benchGreeter;
}
`,
  );

  const cleanup = () => {
    rmSync(root, { recursive: true, force: true });
  };
  return { root, cleanup };
}

describe('buildServicesIndex', () => {
  it('resolves constructor, field, and setter injection, qualifiers, partial multi-impl, and view consumers', async () => {
    const { root, cleanup } = await createServicesFixture();
    try {
      const scan = await scanProject(root);
      const index = buildServicesIndex(root, scan);
      assertNoAbsolutePaths(index);
      expect(index.workspaceRoot).toBe('.');

      const consumer = scan.beans.find((b) => b.fqn === 'com.svcbench.ConsumerService');
      expect(consumer).toBeDefined();
      const ctx = getServiceContext(index, consumer!.id);
      expect(ctx).toBeDefined();

      const kinds = new Set(ctx!.dependencies.map((d) => d.kind));
      expect(kinds.has('constructor')).toBe(true);
      expect(kinds.has('field')).toBe(true);
      expect(kinds.has('setter')).toBe(true);

      const alpha = scan.beans.find((b) => b.beanName === 'greeterAlpha');
      expect(alpha).toBeDefined();

      const fieldInject = ctx!.dependencies.find((d) => d.kind === 'field');
      expect(fieldInject?.resolution).toBe('partial');
      expect(fieldInject?.reason).toMatch(/multiple bean implementations/i);

      const ctorInject = ctx!.dependencies.find((d) => d.kind === 'constructor');
      expect(ctorInject?.resolution).toBe('resolved');
      expect(ctorInject?.targetBeanId).toBe(alpha!.id);

      const setterInject = ctx!.dependencies.find((d) => d.kind === 'setter');
      expect(setterInject?.resolution).toBe('resolved');
      expect(setterInject?.targetBeanId).toBeDefined();
      const alphaCtx = getServiceContext(index, 'greeterAlpha');
      expect(alphaCtx?.knownConsumers.some((c) => c.kind === 'bean' && c.id === consumer!.id)).toBe(
        true,
      );
      expect(
        alphaCtx?.knownConsumers.some(
          (c) => c.kind === 'view' && c.label === 'Bench.list',
        ),
      ).toBe(true);
      for (const c of alphaCtx?.knownConsumers ?? []) {
        expect(c.provenance.file).toMatch(/^src\/main\/java\//);
      }
    } finally {
      cleanup();
    }
  });

  it('omits ignored beans and paths when respectCursorIgnore is true', async () => {
    const { root, cleanup } = await createServicesFixture();
    try {
      writeFileSync(path.join(root, '.cursorignore'), 'src/main/java/com/svcbench/GreeterBeta.java\n');
      const scan = await scanProject(root);
      const index = buildServicesIndex(root, scan, { respectCursorIgnore: true });
      expect(index.beans.some((b) => b.bean.fqn === 'com.svcbench.GreeterBeta')).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('skips @Value and primitive parameters and classifies Jmix framework types as external', async () => {
    const { root, cleanup } = await createServicesFixture();
    try {
      const javaDir = path.join(root, 'src/main/java/com/svcbench');
      writeFileSync(
        path.join(javaDir, 'JmixConsumer.java'),
        `package com.svcbench;
import io.jmix.core.DataManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
@Service
public class JmixConsumer {
  @Autowired
  private DataManager dataManager;
  public JmixConsumer(
      @Value("\${app.port}") int port,
      @Autowired GreeterAlpha greeterAlpha) {}
}
`,
      );
      const scan = await scanProject(root);
      const index = buildServicesIndex(root, scan);
      const bean = scan.beans.find((b) => b.fqn === 'com.svcbench.JmixConsumer');
      expect(bean).toBeDefined();
      const ctx = getServiceContext(index, bean!.id);
      expect(ctx!.dependencies.some((d) => d.declaredType === 'int')).toBe(false);
      expect(ctx!.dependencies.some((d) => d.declaredType.includes('Value'))).toBe(false);
      const dm = ctx!.dependencies.find((d) => d.declaredType.includes('DataManager'));
      expect(dm?.resolution).toBe('external');
      const ctorGreeter = ctx!.dependencies.find(
        (d) => d.kind === 'constructor' && d.resolution === 'resolved',
      );
      expect(ctorGreeter).toBeDefined();
    } finally {
      cleanup();
    }
  });

  it('marks external types and never uses absolute paths in nested scan results', async () => {
    const { root, cleanup } = await createServicesFixture();
    try {
      const javaDir = path.join(root, 'src/main/java/com/svcbench');
      writeFileSync(
        path.join(javaDir, 'ExternalInject.java'),
        `package com.svcbench;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
@Service
public class ExternalInject {
  @Autowired java.time.Clock clock;
}
`,
      );
      const scan = await scanProject(root);
      const index = buildServicesIndex(root, scan);
      const ext = scan.beans.find((b) => b.fqn === 'com.svcbench.ExternalInject');
      const ctx = getServiceContext(index, ext!.id);
      const clockDep = ctx!.dependencies.find((d) => d.declaredType.includes('Clock'));
      expect(clockDep?.resolution).toBe('external');
      assertNoAbsolutePaths(index);
    } finally {
      cleanup();
    }
  });
});