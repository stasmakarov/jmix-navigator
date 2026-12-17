import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  localesFromMessageBundles,
  parseJavaVersionFromBuild,
  parseJmixDependenciesFromBuild,
  parseLocalesFromApplicationConfig,
  parseProjectNameFromSettings,
  parseRepositoriesFromGradle,
  detectDominantIdPrefix,
  stripIdPrefixForDisplay,
  scanProject,
} from '../src/index.js';

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);

describe('project properties extraction', () => {
  it('parses Gradle settings, Java toolchain, repositories, and io.jmix dependencies', () => {
    const settings = "rootProject.name = 'my-app'\n";
    const name = parseProjectNameFromSettings(settings, 'settings.gradle');
    expect(name?.value).toBe('my-app');
    expect(name?.provenance?.line).toBe(1);

    const build = `
java { toolchain { languageVersion = JavaLanguageVersion.of(17) } }
repositories { mavenCentral(); maven { url 'https://nexus.jmix.io/repo' } }
dependencies { implementation 'io.jmix.core:jmix-core-starter' }
`;
    const java = parseJavaVersionFromBuild(build, 'build.gradle');
    expect(java?.value).toBe('17');

    const repos = parseRepositoriesFromGradle(build, 'build.gradle');
    expect(repos.map((r) => r.label).sort()).toEqual(
      expect.arrayContaining(['mavenCentral', 'nexus.jmix.io']),
    );

    const deps = parseJmixDependenciesFromBuild(build, 'build.gradle');
    expect(deps.some((d) => d.coordinate === 'io.jmix.core:jmix-core-starter')).toBe(true);
  });

  it('parses locales from application.properties and message bundles', () => {
    const props = parseLocalesFromApplicationConfig(
      'jmix.core.available-locales = en, ru\n',
      'application.properties',
    );
    expect(props.map((p) => p.value)).toEqual(['en', 'ru']);

    const bundles = localesFromMessageBundles([
      'src/main/resources/messages.properties',
      'src/main/resources/messages_ru.properties',
    ]);
    expect(bundles.map((b) => b.value)).toEqual(['ru']);
  });

  it('detects and strips dominant id prefix for display only', () => {
    const prefix = detectDominantIdPrefix([
      'props_Order',
      'props_Customer',
      'props_Order.list',
    ]);
    expect(prefix).toBe('props_');
    expect(stripIdPrefixForDisplay('props_Order.list', prefix)).toBe('Order.list');
    expect(stripIdPrefixForDisplay('other_Item', prefix)).toBe('other_Item');
  });

  it('integrates project properties via scanProject on jmix-project-props-mini', async () => {
    const result = await scanProject(path.join(FIXTURES, 'jmix-project-props-mini'));
    expect(result.projectProperties?.projectName.value).toBe('props-mini');
    expect(result.projectProperties?.javaVersion?.value).toBe('21');
    expect(result.projectProperties?.locales.map((l) => l.value).sort()).toEqual(['en', 'ru']);
    expect(result.projectProperties?.repositories.some((r) => r.label === 'mavenCentral')).toBe(
      true,
    );
    expect(result.projectProperties?.repositories.some((r) => r.label === 'nexus.jmix.io')).toBe(
      true,
    );
    expect(result.projectProperties?.jmixDependencies.length).toBeGreaterThanOrEqual(2);
    expect(result.projectProperties?.entityViewPrefix).toBe('props_');
  });
});