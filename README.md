# Jmix Navigator

[![CI](https://github.com/stasmakarov/jmix-navigator/actions/workflows/ci.yml/badge.svg)](https://github.com/stasmakarov/jmix-navigator/actions/workflows/ci.yml)

Расширение для Cursor / VS Code: навигатор по проекту на Jmix 3.x — аналог панели Jmix Studio, но без генерации кода. Код пишет агент Cursor, навигатор даёт ему и человеку факты о проекте: дерево сущностей, экранов, ролей, Liquibase, messages и меню, карточку сущности, проверки консистентности, контекст для чата, MCP и CLI.

**Статус:** проектирование. Следующий шаг — пре-MVP (см. [ROADMAP](docs/ROADMAP.md)).

## Headless CLI (Phase 2)

Команда `jmix-navigator` (пакет `@jmix-navigator/cli`): `summary`, `find`, `context`, `check`, `map`, отладочный `scan`. Сборка: `npm run build`, запуск: `node packages/cli/dist/cli.js` или `npm run scan -- <path>` для полного скана.

Подробно: **[docs/CLI.md](docs/CLI.md)** — глобальные флаги, JSON envelope, коды выхода, примеры.

## Read-only MCP (Phase 2b)

Пакет `@jmix-navigator/mcp-server`: stdio MCP над тем же core, что CLI и расширение (`find_entity`, `get_entity_context` в первом срезе).

Сборка и пример `.cursor/mcp.json`: **[docs/MCP.md](docs/MCP.md)**.

## Документы
- [DESIGN.md](docs/DESIGN.md) — дизайн-документ
- [CLI.md](docs/CLI.md) — headless CLI для ботов и CI
- [MCP.md](docs/MCP.md) — read-only MCP server для Cursor
- [RELEASING.md](docs/RELEASING.md) — cutting a VSIX release and Open VSX publish
- [ROADMAP.md](docs/ROADMAP.md) — план по фазам
- [BEST-PRACTICES.md](docs/BEST-PRACTICES.md) — структура Jmix-проекта для агентской разработки
- [JMIX-SKILLS-REVIEW.md](docs/JMIX-SKILLS-REVIEW.md) — разбор jmix-agent-toolkit
- [research/jmix-agent-rules.mdc](docs/research/jmix-agent-rules.mdc) — компактные правила для агента (исследование)
- [research/forum-pain-points/](docs/research/forum-pain-points/README.md) — на чём спотыкаются на форумах Jmix; из этого выросли скиллы в [skills/](skills) (в репозитории лежат как материал, не как часть расширения)
