import type { ServiceContextResult, ServiceConsumerRef, ServiceInjectionEdge } from '@jmix-navigator/core';

function escapeMd(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+-.!|>]/g, '\\$&');
}

function formatConsumer(c: ServiceConsumerRef): string {
  return `- [${c.kind}] ${escapeMd(c.label)} (\`${c.provenance.file}:${c.provenance.line}\`)`;
}

function formatDependency(d: ServiceInjectionEdge): string {
  const target = d.targetBeanId ?? d.declaredTypeFqn ?? d.declaredType;
  const extra = d.reason ? ` — ${d.reason}` : '';
  return `- ${d.kind} **${escapeMd(d.declaredType)}** → ${escapeMd(target)} (\`${d.resolution}\`) at \`${d.provenance.file}:${d.provenance.line}\`${extra}`;
}

export function formatServiceContextMarkdown(ctx: ServiceContextResult): string {
  const bean = ctx.bean;
  const header = `# Service: ${bean.fqn}

- Bean name: \`${bean.beanName ?? '(default)'}\`
- Module: \`${bean.moduleId}\`
- Source: \`${bean.provenance.file}:${bean.provenance.line}\`
`;

  const deps =
    ctx.dependencies.length === 0
      ? '_No injection sites resolved for this bean._'
      : ctx.dependencies.map(formatDependency).join('\n');

  const consumers =
    ctx.knownConsumers.length === 0
      ? '_No known static consumers (beans/views/endpoints) in workspace._'
      : ctx.knownConsumers.map(formatConsumer).join('\n');

  const partial =
    ctx.partialReasons.length === 0
      ? '_No partial-resolution reasons recorded._'
      : ctx.partialReasons.map((r) => `- ${escapeMd(r)}`).join('\n');

  return `${header}

## Dependencies

${deps}

## Known consumers

${consumers}

## Partial resolution notes

${partial}
`;
}