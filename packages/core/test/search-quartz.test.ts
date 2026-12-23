import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { scanSearchAndQuartzAddons } from '../src/addons/search-quartz.js';

function assertPosixRelative(file: string) {
  expect(file).not.toMatch(/\\/);
  expect(path.isAbsolute(file)).toBe(false);
}

describe('scanSearchAndQuartzAddons', () => {
  it('detects search index, quartz jobs, cron, and config keys; honors .cursorignore', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-search-quartz-'));
    try {
      writeFileSync(path.join(tmp, 'settings.gradle'), "rootProject.name = 'search-quartz-test'\n", 'utf8');
      writeFileSync(path.join(tmp, 'build.gradle'), 'plugins { id \'java\' }\n', 'utf8');

      const javaDir = path.join(
        tmp,
        'src/main/java/com/example/search',
      );
      mkdirSync(javaDir, { recursive: true });
      writeFileSync(
        path.join(javaDir, 'OrderIndex.java'),
        `package com.example.search;

import io.jmix.searchui.annotation.JmixEntitySearchIndex;
import io.jmix.searchui.annotation.AutoMappedField;
import io.jmix.searchui.annotation.ManualMappingDefinition;
import com.example.entity.Order;

@JmixEntitySearchIndex(entity = Order.class, indexName = "order")
public interface OrderIndex {
    @AutoMappedField(include = {"name"})
    void autoMap();

    @ManualMappingDefinition
    void manualMap();
}
`,
        'utf8',
      );

      const quartzDir = path.join(tmp, 'src/main/java/com/example/jobs');
      mkdirSync(quartzDir, { recursive: true });
      writeFileSync(
        path.join(quartzDir, 'SampleJob.java'),
        `package com.example.jobs;

import org.quartz.Job;
import org.quartz.JobExecutionContext;

public class SampleJob implements Job {
    public void execute(JobExecutionContext context) {}
}
`,
        'utf8',
      );

      writeFileSync(
        path.join(quartzDir, 'BeanJob.java'),
        `package com.example.jobs;

import org.springframework.scheduling.quartz.QuartzJobBean;

public class BeanJob extends QuartzJobBean {
    @Override
    protected void executeInternal(org.quartz.JobExecutionContext context) {}
}
`,
        'utf8',
      );

      writeFileSync(
        path.join(quartzDir, 'SchedulerConfig.java'),
        `package com.example.jobs;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.quartz.JobDetail;
import org.quartz.Trigger;
import org.springframework.scheduling.quartz.CronScheduleBuilder;

@Configuration
public class SchedulerConfig {
    @Bean
    public JobDetail sampleJobDetail() { return null; }

    @Bean
    public Trigger sampleTrigger() {
        CronScheduleBuilder.cronSchedule("0 0 12 * * ?");
        return null;
    }
}
`,
        'utf8',
      );

      const resDir = path.join(tmp, 'src/main/resources');
      mkdirSync(resDir, { recursive: true });
      writeFileSync(
        path.join(resDir, 'application.properties'),
        'jmix.search.enabled=true\njmix.quartz.auto-start=true\n',
        'utf8',
      );

      mkdirSync(path.join(tmp, 'secret'), { recursive: true });
      writeFileSync(path.join(tmp, 'secret', 'HiddenJob.java'), 'class HiddenJob implements Job {}\n', 'utf8');
      writeFileSync(path.join(tmp, '.cursorignore'), 'secret/\n', 'utf8');

      const result = await scanSearchAndQuartzAddons(tmp, undefined, {
        respectCursorIgnore: true,
      });

      expect(result.searchIndexes.length).toBeGreaterThanOrEqual(1);
      expect(result.searchIndexes[0]?.indexName).toBe('order');
      expect(result.searchFieldMappings.some((m) => m.kind === 'auto-mapped')).toBe(true);
      expect(result.searchFieldMappings.some((m) => m.kind === 'manual-mapping')).toBe(true);

      expect(result.quartzJobs.some((j) => j.kind === 'implements-job')).toBe(true);
      expect(result.quartzJobs.some((j) => j.kind === 'extends-quartz-job-bean')).toBe(true);
      expect(result.quartzBeanRegistrations.length).toBeGreaterThanOrEqual(2);
      expect(result.quartzBeanRegistrations.map((b) => b.beanMethod).sort()).toEqual(
        expect.arrayContaining(['sampleJobDetail', 'sampleTrigger']),
      );
      expect(result.quartzCronExpressions.some((c) => c.cronExpression.includes('*'))).toBe(true);

      expect(result.searchConfigKeys.some((k) => k.key === 'jmix.search.enabled')).toBe(true);
      expect(result.quartzConfigKeys.some((k) => k.key === 'jmix.quartz.auto-start')).toBe(true);

      const allFiles = [
        ...result.searchIndexes.map((f) => f.source.file),
        ...result.quartzJobs.map((f) => f.source.file),
        ...result.searchConfigKeys.map((f) => f.source.file),
      ];
      for (const file of allFiles) {
        assertPosixRelative(file);
      }
      expect(allFiles.some((f) => f.includes('secret/'))).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('parses nested YAML leaf keys without cross-prefix leakage', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-search-quartz-yaml-'));
    try {
      writeFileSync(path.join(tmp, 'settings.gradle'), "rootProject.name = 'yaml-test'\n", 'utf8');
      writeFileSync(path.join(tmp, 'build.gradle'), 'plugins { id \'java\' }\n', 'utf8');
      const resDir = path.join(tmp, 'src/main/resources');
      mkdirSync(resDir, { recursive: true });
      writeFileSync(
        path.join(resDir, 'application.yml'),
        `jmix:
  search:
    index:
      refresh: 30s
  quartz:
    thread-count: 4
other:
  search:
    enabled: true
`,
        'utf8',
      );

      const result = await scanSearchAndQuartzAddons(tmp);

      const searchKeys = result.searchConfigKeys.map((k) => k.key);
      const quartzKeys = result.quartzConfigKeys.map((k) => k.key);

      expect(searchKeys).toContain('jmix.search.index.refresh');
      expect(searchKeys).not.toContain('jmix.search.refresh');
      expect(searchKeys).not.toContain('jmix.search.thread-count');
      expect(searchKeys).not.toContain('jmix.search.enabled');
      expect(quartzKeys).toContain('jmix.quartz.thread-count');
      expect(quartzKeys).not.toContain('jmix.search.thread-count');
      expect(searchKeys).not.toContain('other.search.enabled');
      expect(quartzKeys).not.toContain('other.search.enabled');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});