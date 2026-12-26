# Jmix Navigator

[![CI](https://github.com/stasmakarov/jmix-navigator/actions/workflows/ci.yml/badge.svg)](https://github.com/stasmakarov/jmix-navigator/actions/workflows/ci.yml)

Расширение для Cursor / VS Code: навигатор по проекту на Jmix 3.x — аналог панели Jmix Studio, но без генерации кода. Код пишет агент Cursor, навигатор даёт ему и человеку факты о проекте: дерево сущностей, экранов, ролей, Liquibase, messages и меню, карточку сущности, проверки консистентности, контекст для чата, MCP и CLI.

> Independent community tool, not affiliated with, endorsed by, or sponsored by Haulmont or Jmix. Jmix is a trademark of Haulmont.

**Статус:** проектирование. Следующий шаг — пре-MVP (см. [ROADMAP](docs/ROADMAP.md)).

## StarTree companion (optional)

The hyperbolic focus-graph companion [`packages/vscode-startree`](packages/vscode-startree) (`stasmakarov.jmix-navigator-startree`) is licensed separately under **PolyForm Small Business License 1.0.0** and connects to the main Apache-2.0 extension via `JmixNavigatorApi` (`jmix-navigator/api`). See root [NOTICE](NOTICE).

## Headless CLI (Phase 2)

Команда `jmix-navigator` (пакет `@jmix-navigator/cli`): `summary`, `find`, `context`, `check`, `map`, отладочный `scan`. Сборка: `npm run build`, запуск: `node packages/cli/dist/cli.js` или `npm run scan -- <path>` для полного скана.

Подробно: **[docs/CLI.md](docs/CLI.md)** — глобальные флаги, JSON envelope, коды выхода, примеры.

## Read-only MCP (Phase 2b)

Пакет `@jmix-navigator/mcp-server`: stdio MCP над тем же core, что CLI и расширение (`find_entity`, `get_entity_context`, `list_skills`, `load_skill` и остальные read-only tools).

Сборка и пример `.cursor/mcp.json`: **[docs/MCP.md](docs/MCP.md)**.

## Редактор messages (фаза 2)

Команда **Jmix Navigator: Edit Messages** (палитра команд, контекстное меню группы Message Bundle и узла bundle) открывает таблицу одного логического bundle: строка — ключ, колонки — локали (`default`, `en`, `ru`, …). Фильтр ищет по ключам и значениям, переключатель **Only missing** оставляет ключи, которых нет или которые пустые хотя бы в одной существующей локали. Пустая, пробельная и отсутствующая ячейки подсвечиваются по-разному; fallback другой локали — только подсказка.

Запись идёт в уже открытые документы через `WorkspaceEdit`, поэтому работают штатные Undo/Redo, dirty-состояние и несохранённый буфер. Кнопка Undo в таблице вызывает undo редактора для последней правки. Если файл изменился после загрузки таблицы, правка той же ячейки не затирает чужое значение: таблица перечитывается. Новый ключ ставится рядом с соседними ключами того же префикса (`User.*` или группа до `/`), иначе в конец файла. Удаление ключа спрашивает подтверждение и снимает запись во всех локалях bundle, не трогая соседние комментарии. Файл из `.cursorignore` остаётся видимым и помечается только для чтения. Переименование ключей в этой версии нет.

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
