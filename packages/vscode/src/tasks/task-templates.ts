export function slugFromTitle(title: string): string {
  const normalized = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'task';
}

export function newTaskMarkdown(title: string, branch: string): string {
  return `---
branch: ${branch}
---
# Задание: ${title}

## Готово, когда

## Итог

`;
}

export function followUpTaskMarkdown(
  title: string,
  branch: string,
  parentFile: string,
  tailText: string,
): string {
  return `---
branch: ${branch}
parent: ${parentFile}
---
# Задание: ${title}

## Готово, когда
- [ ] ${tailText}

## Итог

`;
}

const COPY_FOR_AGENT_SUFFIX = `

---
В конце работы обязательно заполни секцию «## Итог» в этом файле задания: укажи PR, коммиты, что сделано, и оставь «- [ ]» для всего недоделанного или замеченного по ходу.
`;

export function formatCopyForAgent(taskMarkdown: string): string {
  return `${taskMarkdown.trimEnd()}${COPY_FOR_AGENT_SUFFIX}`;
}