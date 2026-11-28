# OntoIndex: оценка пригодности для Jmix Navigator

**Дата:** 28.11.2026, Europe/Moscow (UTC+3).  
**Источник:** [`ontograph/ontoindex`](https://github.com/ontograph/ontoindex), ветка `master`.  
**Зафиксированная ревизия:** [`7e5c6fbc12ead1cce4082164a97d841d0410d14a`](https://github.com/ontograph/ontoindex/tree/7e5c6fbc12ead1cce4082164a97d841d0410d14a) (commit 25.11.2026 01:58 MSK, штамп `2026-11-25T01:58:58+03:00`, автор gkat: «fix: count untracked files consistently in freshness checks»).  
**Клон:** `/workspace/vendor-skills-review/src/ontoindex`. Все ссылки на файлы ниже закреплены на этом SHA.

Это не аудит agent skills (как [amplicode-spring.md](amplicode-spring.md) или [vaadin.md](vaadin.md)), а оценка внешнего code-graph инструмента как возможной зависимости, образца контракта или MCP-бэкенда для Jmix Navigator. Контекст навигатора: [DESIGN.md](/workspace/jmix-navigator/docs/DESIGN.md) и [ROADMAP.md](/workspace/jmix-navigator/docs/ROADMAP.md) (копии на этой машине от 19.11.2026). Сами эти документы в этом разборе не менялись.

## Короткий вывод

OntoIndex — зреющий, активно разрабатываемый локальный code-graph для агентов: tree-sitter, граф в LadybugDB, CLI, MCP stdio, HTTP API и веб-UI. Для Jmix Navigator его **не стоит брать ни как npm-зависимость, ни как графовый/MCP-бэкенд**. Лицензия AGPL-3.0-or-later, рантайм тяжёлый и чужой (Node ≥ 22.12, нативные парсеры, встроенная графовая БД, опциональные эмбеддинги), а предметной модели Jmix нет: XML-дескрипторы, messages, Liquibase и `@JmixEntity` в поддерживаемых языках отсутствуют, Spring покрыт в основном HTTP-маршрутами, ORM-фаза заточена под Prisma/Supabase. Имеет смысл только позже заимствовать *идеи* контракта (компактные facade-tools, freshness относительно git, impact), без кода и без подмены собственного GraphStore.

## 1. Что это и как устроено

Самоописание из README:

> Graph-powered code intelligence for AI agents. OntoIndex builds a local code graph for a repository and exposes it through a CLI, an MCP server, an HTTP API, and a browser UI.

Источник: [README.md:3](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L3).

Индекс локальный: данные репозитория в `.ontoindex/`, глобальный реестр путей и метаданных в `~/.ontoindex/` ([README.md:24-25](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L24-L25)).

Поток из [ARCHITECTURE.md:18-24](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ARCHITECTURE.md#L18-L24) и [README.md:307-332](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L307-L332):

1. `ontoindex analyze` гоняет ingestion pipeline (скан → tree-sitter parse → разрешение импортов/вызовов/типов → извлечение routes/tools/ORM) и кладёт `KnowledgeGraph` в LadybugDB под `.ontoindex/`.
2. Тот же LocalBackend обслуживает CLI, MCP stdio и HTTP (`ontoindex serve`) для React/Vite UI.
3. Репозиторий регистрируется в `~/.ontoindex/registry.json`.

Монорепозиторий: пакет `ontoindex` (CLI/MCP/ingestion), `ontoindex-web`, `ontoindex-shared`, нативный аддон `ontoindex-native`, skills/плагины для Claude и Cursor ([ARCHITECTURE.md:7-14](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ARCHITECTURE.md#L7-L14)).

Происхождение: в продукт входит код GitNexus; раньше GitNexus и OntoIndex распространялись под Apache-2.0, сейчас проект под AGPL ([NOTICE:1-10](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/NOTICE#L1-L10), [README.md:456-458](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L456-L458)). В `ontoindex/package.json` автором пакета указан Abhigyan Patwari ([ontoindex/package.json:5](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/package.json#L5)); текущие коммиты в истории в основном Evgeniy Rasyuk / er77 и gkat. Контакт «Enterprise» в README: `erasyuk@gmail.com` ([README.md:15](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L15)). Отдельной опубликованной коммерческой лицензии в дереве я не нашёл — только AGPL и этот контакт.

Слово «ontology» в маркетинговом описании GitHub («Code Graph mcp solutions for AI agents with ontology and sentence») не сопровождается OWL/RDF/SPARQL-схемой: в клоне нет `.owl`/`.ttl`/`.rdf`. В коде есть `ontoindex/src/core/ontology/validation-report.ts` — формат отчёта по constraint findings, не формальная онтология. В схеме графа есть узлы `Concept` для docs-sidecar ([ontoindex/src/core/lbug/schema.ts:148-166](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/lbug/schema.ts#L148-L166)). ADR прямо говорит не добавлять «ontology generation, business knowledge graph» ([ADR_SEMANTICA_EVIDENCE_AND_GOVERNANCE_ADOPTION.md:257](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ADR_SEMANTICA_EVIDENCE_AND_GOVERNANCE_ADOPTION.md#L257)). Для навигатора готовой Jmix-онтологии здесь нет.

## 2. Язык и рантайм

- Основной язык: TypeScript (по GitHub Linguist ≈ 19 MB TS против JS/Python/Rust значительно меньше). Пакет `"type": "module"`, CLI: `ontoindex` → `dist/cli/index.js` ([ontoindex/package.json:2-31](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/package.json#L2-L31)).
- Node.js: `>=22.12.0 <26.0.0` ([ontoindex/package.json:engines, в том же файле](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/package.json)). README отдельно пишет, что Node 20 больше не поддерживается, потому что `commander@15` требует 22.12 ([README.md:92-93](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L92-L93)).
- Нативные зависимости: vendored tree-sitter и грамматики, включая `tree-sitter-java`; опционально kotlin/swift/dart/proto. `postinstall` патчит и собирает native addons ([ontoindex/package.json:55](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/package.json#L55)). Для сборки нужны python3, make, g++ (на Windows — MSVC Build Tools) ([README.md:43-49](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L43-L49)).
- На Apple Silicon штатный release tarball «currently contains only the Linux native addon»; нужен source build с Rust toolchain и Xcode CLT ([README.md:116-126](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L116-L126)). Для навигатора на машине Станислава это существенный эксплуатационный факт, если когда-либо рассматривать companion-установку.
- В публичный npm пакет не публикуется: `npm` registry для `ontoindex` и `@ontograph/ontoindex` на 28.11.2026 отвечает Not found. Установка — GitHub release tarball / install-скрипт ([README.md:153-157](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L153-L157)). README при этом всё ещё указывает «Current GitHub release: `2.2.1`» ([README.md:12](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L12)) и примеры tarball 2.2.1, хотя в `package.json` версия **3.2.3**, а последний GitHub Release — `github-release/3.2.3` (опубликован 18.11.2026 10:33 MSK). Документация по версии отстаёт от релизов.

## 3. Лицензия

- SPDX в манифестах: `AGPL-3.0-or-later` (корневой `package.json`, `ontoindex/package.json`, `ontoindex-shared`, `ontoindex-web`, `ontoindex-native`). Текст — GNU AGPL v3 ([LICENSE](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/LICENSE), [README.md:471-473](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L471-L473)).
- Copyleft с network clause: связывание или предоставление изменённого OntoIndex как сетевого сервиса (в том числе MCP/HTTP server) обязывает раскрывать соответствующий исходный код на условиях AGPL. Встраивание в расширение VS Code/Cursor или в `jmix-navigator-core` как зависимость practically тащит AGPL на производное. Это несовместимо с типичной моделью расширения, если навигатор не готов сам стать AGPL-3.0-or-later. *Я не юрист; это инженерная оценка риска, не юридическое заключение.*
- Заимствовать идеи, формат ответов и названия рёбер, не копируя код, лицензия не запрещает. Копировать схемы/исходники «как образец реализации» уже рискованно.

## 4. Зрелость

По состоянию на 28.11.2026 (GitHub API + полный git log клона):

| Факт | Значение |
|---|---|
| Создан репозиторий | 08.06.2026 18:55 MSK (`created_at` 2026-06-08T15:55:50Z) |
| Первый коммит в истории | 09.06.2026 06:23 MSK, «Initial release snapshot» (`64d357df…`) |
| HEAD | 25.11.2026 01:58 MSK, `7e5c6fbc…` |
| Коммитов | 474 |
| Авторы `git shortlog -sn --all` | Evgeniy Rasyuk 381, OntoIndex Release 106, gkat 22, dependabot 21, er77 13, github-actions 6, Codex 5 |
| Contributors API | er77 320, dependabot 21, gkat 9 |
| Stars / forks / watchers | 48 / 8 / 48; subscribers 1 |
| Open issues | 1: [#79 Tree-sitter 0.25 upgrade readiness](https://github.com/ontograph/ontoindex/issues/79). Ещё 4 открытых Dependabot PR (API `open_issues_count=5`) |
| PR всего (search) | 199 |
| Последний GitHub Release | OntoIndex 3.2.3, 18.11.2026 10:33 MSK, не prerelease. HEAD на 7 коммит-дней новее, версия в дереве всё ещё 3.2.3 |
| Тесты | Vitest. В клоне 656 файлов `ontoindex/test/unit/*.test.ts` и 136 `ontoindex/test/integration/*.test.ts` (плюс фикстуры, bench, тесты web). CI: `.github/workflows/ci.yml`, `ci-tests.yml`, `ci-e2e.yml`, `ci-quality.yml`, CodeQL, Docker, release-please и др. |
| Дистрибуция | Не npm; GitHub tarball + ghcr.io образы (`ghcr.io/ontograph/ontoindex`, `ontoindex-web`) |

Проект молодой (~5,5 месяца публичной истории), но с очень частыми релизами (линейка 1.9 → 3.2 за полгода) и большой тестовой базой. Это не брошенный прототип. Обратная сторона: API и документация не всегда успевают (README про 2.2.1; [ARCHITECTURE.md:29-46](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ARCHITECTURE.md#L29-L46) всё ещё перечисляет старые MCP tools `list_repos` / `query` / `cypher` / `context`, тогда как актуальный фасад — `discover` / `search` / `inspect` / `impact` / `audit` / `refactor` / `manage` / `docs`, см. §7). Звёзд мало, круг коммитеров узкий. Тестовый набор я в этом обзоре **не запускал**.

## 5. Java, XML, Spring — что есть на самом деле

**Java есть, как язык общего назначения.** Провайдер `javaProvider`: расширения только `.java`, запросы tree-sitter, extractors классов/методов/полей/вызовов/heritage, стратегия MRO `implements-split` ([ontoindex/src/core/ingestion/languages/java.ts:30-46](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/ingestion/languages/java.ts#L30-L46)). В тестовых фикстурах много сценариев разрешения Java (вызовы, super, поля, enum, switch и т.д.). Kotlin — отдельный опциональный парсер.

**XML как язык не поддерживается.** `SupportedLanguages` — JS/TS/Python/Java/C/C++/C#/Go/Ruby/Rust/PHP/Kotlin/Swift/Dart/Vue/Cobol, без XML ([ontoindex-shared/src/languages.ts:7-25](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex-shared/src/languages.ts#L7-L25)). Карта расширений для Java — только `.java` ([ontoindex-shared/src/language-detection.ts:39-58](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex-shared/src/language-detection.ts#L39-L58)). Список «исходников» для experimental file-delta тоже без `.xml`, `.properties`, `.gradle`, `.yml` ([ontoindex/src/core/analyze-delta.ts:31-61](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/analyze-delta.ts#L31-L61)). Упоминания `pom.xml` — маркеры границ сервиса/wiki, не парсер XML ([ontoindex/src/core/wiki/generator.ts:1037](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/wiki/generator.ts#L1037)). Для навигатора это решающий пробел: views, menu, Liquibase, часть security живут в XML (DESIGN §5.3–5.6, §3: XML через `fast-xml-parser`).

**Spring — узко, про HTTP, не про Jmix.**

- Детект «это Spring» по пути: каталог `/controller(s)/` или файл `*controller.java`; сервисы — `/service(s)/` как `java-service`, без разбора аннотаций ([ontoindex/src/core/ingestion/framework-detection/java-frameworks.ts:7-23](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/ingestion/framework-detection/java-frameworks.ts#L7-L23)).
- Список аннотаций для фреймворка `spring`: `@RestController`, `@Controller`, `@GetMapping`, `@PostMapping`, `@RequestMapping` ([ontoindex/src/core/ingestion/framework-detection/index.ts:102-104](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/ingestion/framework-detection/index.ts#L102-L104)). `@JmixEntity`, `@ViewController`, `DataManager`, EclipseLink в исходниках ingestion я не нашёл (поиск `jmix` по дереву пуст).
- HTTP-плагин достаёт Spring `@RequestMapping` / `@(Get|Post|…)Mapping`, плюс RestTemplate / WebClient / OkHttp ([ontoindex/src/core/group/extractors/http-patterns/java.ts:11-21](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/group/extractors/http-patterns/java.ts#L11-L21)). Это полезно универсальному call/route graph, но не заменяет карточку сущности, связи entity↔view XML, роли и changelog.

**ORM-фаза не про JPA.** Она явно «Prisma + Supabase» и строит рёбра `QUERIES` regex-ом по `prisma.model.findMany` / `supabase.from(...)` ([ontoindex/src/core/ingestion/pipeline-phases/orm.ts:1-8](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/ingestion/pipeline-phases/orm.ts#L1-L8), [workers/orm-extractor.ts:1-19](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/ingestion/workers/orm-extractor.ts#L1-L19)). К EclipseLink / DataManager / Liquibase отношения не имеет.

Итого: Java call/import/extends graph — да; предметный Jmix-граф — нет.

## 6. Как индексирует

| Слой | Факт |
|---|---|
| Парсер | Tree-sitter (vendored runtime + грамматики). Не java-parser и не PSI. |
| LSP | Не основа индекса. Опциональный probe «есть ли language-server на PATH» при diagnose: TypeScript, Python, Rust — **не Java** ([ontoindex/src/mcp/shared/target-context.ts:209, 1170-1178](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/mcp/shared/target-context.ts#L1170-L1178)). Env `ONTOINDEX_LSP_REFERENCES` влияет на режим тщательности, не заменяет парсер. |
| Графовая БД | Встроенная **LadybugDB** (`@ladybugdb/core ^0.17.1`), не отдельный сервер Neo4j. Схема: много NODE TABLE (File, Class, Method, Route, …) и одна `CodeRelation` с полем `type` ([ontoindex/src/core/lbug/schema.ts:1-10](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/lbug/schema.ts#L1-L10)). Типы рёбер: `CONTAINS`, `DEFINES`, `IMPORTS`, `CALLS`, `EXTENDS`, `IMPLEMENTS`, `HAS_METHOD`, `HANDLES_ROUTE`, `QUERIES` и др. ([ontoindex-shared/src/lbug/schema-constants.ts:51-74](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex-shared/src/lbug/schema-constants.ts#L51-L74)). В памяти на этапе ingest также используется Graphology. Миграционный хвост KuzuDB ещё упоминается в `run-analyze.ts`. |
| Эмбеддинги | Опциональны. `ontoindex analyze` по умолчанию сохраняет уже существующие векторы; `--embeddings` пересчитывает ([README.md:172](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L172)). Локальная модель по умолчанию `Snowflake/snowflake-arctic-embed-xs` (384 dims, в комментарии ~90 MB) через `@huggingface/transformers` + `onnxruntime-node` ([embedder.ts:7](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/embeddings/embedder.ts#L7), [types.ts:225-232](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/embeddings/types.ts#L225-L232)). Альтернатива — HTTP-эндпоинт `ONTOINDEX_EMBEDDING_URL` + `ONTOINDEX_EMBEDDING_MODEL` ([http-client.ts:30-36](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/embeddings/http-client.ts#L30-L36)). Поиск: BM25, опциональный semantic, RRF. |
| Инкремент | Есть experimental file-delta; при «unsafe» или пустом наборе изменений пайплайн **откатывается на полный analyze** ([analyze-delta.ts:271-277](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/core/analyze-delta.ts#L271-L277)). Это другая модель, чем целевой бюджет навигатора «изменение одного файла ≤ 300 мс p95» (DESIGN §10). Я это не измерял. |
| Freshness | Индекс сверяется с git HEAD / worktree; есть отдельные ADR про committed vs working-tree graph. |

Узлы схемы — универсальные AST-символы (Class/Method/Route/Process/Community), не Entity/View/Role/Changeset/Message из DESIGN §4. Совпадения словаря (`Enum`, `Module`, `Annotation`) поверхностны и не несут Jmix-идентичности.

## 7. MCP и CLI

Оба есть и являются основным продуктом.

**CLI** (из README и `ontoindex/src/cli/`): `analyze`, `query`, `setup`, `mcp`, `mcp-doctor`, `serve`, `wiki` (помечен deprecated), `status`, плюс impact/review/docs/audit и др. `setup` сам прописывает MCP-клиентов и **пишет skills**:

- Cursor: `~/.cursor/skills/ontoindex/` ([setup.ts:1049-1060](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/cli/setup.ts#L1049-L1060));
- Codex: `~/.agents/skills/ontoindex/` ([setup.ts:1091-1108](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/cli/setup.ts#L1091-L1108)) — соседний каталог с глобальными Jmix-скиллами в `~/.agents/skills/`, не те же symlink-имена, но тот же корень skills;
- в репозиторий может писать `.claude/skills/…` и (если включить) `AGENTS.md`/`CLAUDE.md` (`--write-agents-md` в бенчмарке по умолчанию выключен).

Это расходится с правилом навигатора не менять пользовательский MCP-конфиг автоматически (DESIGN §9.2) и с нежеланием плодить глобальные скиллы.

**MCP.** Актуальный публичный фасад сжимает внутренние tools в action-dispatched обёртки: `discover`, `search`, `inspect`, `impact`, `audit`, `refactor`, `manage`, `docs` ([ontoindex/src/mcp/facade/tool-definitions.ts:74-81](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/mcp/facade/tool-definitions.ts#L74-L81)). Старый список в `ARCHITECTURE.md` и подробный реестр в `ontoindex/src/mcp/tools.ts` (`list_repos`, `query`, `cypher`, `rename`, `replace_symbol`, …) всё ещё в дереве — документация и код расходятся.

Важно для навигатора: фасад **не read-only**. `refactor` умеет `replace` / `sandbox` apply / `safe_refactor` при `confirm` и «backend write permission»; rename apply заявлен как unavailable, но replace — нет ([tool-definitions.ts:996-1072](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/mcp/facade/tool-definitions.ts#L996-L1072)). DESIGN §9.2 прямо требует: «реализация не предоставляет shell, запись, миграции или выполнение кода», tools вроде `find_entity` / `get_entity_context` / `check_consistency`. Поднимать OntoIndex как MCP-бэкенд навигатора значило бы либо отрезать половину продукта, либо нарушить свой контракт.

Wiki-генерация — отдельный, уже deprecated путь, и для него нужны `OPENAI_API_KEY` / `ONTOINDEX_API_KEY` / Azure / Cursor CLI ([ontoindex/src/cli/wiki.ts:97-204](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/src/cli/wiki.ts#L97-L204)). Для индексации и MCP ключ LLM **не обязателен**.

## 8. Внешние зависимости и сервисы

Обязательно для CLI/MCP локально:

- Node 22.12–25, git, native toolchain для парсеров.
- LadybugDB как нативная библиотека внутри процесса. На Linux x64 installer может предзагрузить расширения `fts` и `vector`; иначе runtime «asks LadybugDB to download extensions during `INSTALL fts` / `INSTALL VECTOR`» ([README.md:128-131](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/README.md#L128-L131)). Это сетевая зависимость при первом индексе, не отдельный Docker-демон, но и не полностью офлайн из коробки.
- Эмбеддинги: либо локальное скачивание модели Hugging Face (~90 MB, по комментарию в коде), либо свой HTTP embed endpoint. Для обычного `analyze` без `--embeddings` не обязательны, если векторов ещё нет.

Опционально:

- Docker Compose: `ontoindex-server` на порту 4747 и `ontoindex-web` на 4173, volume с индексами, опциональный read-only mount воркспейса ([docker-compose.yaml](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/docker-compose.yaml), [.env.example](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/.env.example)). Для ядра навигатора не нужен.
- LLM-ключи — для deprecated `wiki` и, при желании, чата в web UI (в коде server есть провайдеры openai/openrouter/azure/cursor). Не проверял, обязателен ли ключ, чтобы просто открыть граф в UI.

Телеметрия: в runtime-зависимостях пакета есть `@scarf/scarf ^1.4.0` ([ontoindex/package.json:62](https://github.com/ontograph/ontoindex/blob/7e5c6fbc12ead1cce4082164a97d841d0410d14a/ontoindex/package.json#L62)) — npm-пакет, который обычно сообщает установку на scarf.sh. В README в разделе Security этого нет. Для встраивания в расширение это лишний канал.

## 9. Производительность

Маркетинг: «Supports extra large codebases» (описание GitHub). В репозитории есть обвязка `npm run bench:large` (измерение analyze/status, RSS sampling, opt-in лимит peak RSS) и микробенч merge RRF в `ontoindex/test/bench/` (отношение ~1.63 к контрольной сортировке 20 чисел — это не бенч индексации репозитория). Готовых опубликованных цифр «N файлов Java за T секунд / M MB» в README/TESTING я не нашёл, прогон бенчмарка не делал.

Сопоставить с бюджетами навигатора (DESIGN §10: холодный скан ≤ 3 с p95 на ~500 файлов, инкремент ≤ 300 мс, память ≤ 150 MB) можно только качественно: persistent LadybugDB + native tree-sitter + опциональный ONNX — другой класс тяжести, чем in-memory `java-parser` + `fast-xml-parser` без CST после извлечения фактов. Для панели VS Code на каждое сохранение это, скорее всего, слишком тяжело; как редкий полный индекс companion-инструмента — возможно, но не измерено.

## 10. Что из этого полезно навигатору

**Не брать как зависимость.** AGPL-3.0-or-later; Node ≥ 22.12; native addons и LadybugDB; нет XML/Jmix-модели; пакет не в npm; на darwin-arm64 release addon может отсутствовать. Это сломает и лицензию, и архитектурные границы `core` (DESIGN §3: core без лишней инфраструктуры, граф в памяти, свой CST→FileFacts).

**Не брать как MCP/CLI-бэкенд «вместо своего core».** Граф отвечает на другие вопросы (кто вызывает метод, какой HTTP route, blast radius символа), а не «какие экраны и роли у сущности». Нет message keys, changelog columns, view XML, feature-дерева. MCP не read-only. `setup` пишет чужие skills и MCP-конфиг. Предметные tools §9.2 всё равно пришлось бы писать сверху — дешевле писать их на своём GraphStore, как и задумано в фазе 2 ROADMAP.

**Имеет смысл как источник идей (не кода) для фазы 2+:**

1. **Компактный MCP-фасад.** Много мелких tools свёрнуты в несколько action-dispatched (`discover`/`search`/`inspect`/`impact`). У навигатора набор уже маленький и предметный; идея «не раздувать реестр» полезна, если появятся architecture/profile tools в фазе 3.
2. **Freshness / stale / notReady относительно git и размера worktree-графа.** У навигатора уже заложены `modelRevision`, `snapshotSource`, stale/notReady (DESIGN §9.2). Стоит при реализации свериться с тем, как OntoIndex отказывается считать граф доказательством, пока он stale (формулировки в `setup.ts` и ADR про committed graph) — как с чеклистом, не как с копипастой.
3. **Impact / blast radius** как форма ответа агенту («что задето besides this symbol»). Для MVP+1 не нужно; как форма для позднего `impact`-подобного tool или для архитектурного слоя — да. Считать его по своему графу entity/view/role, не по CALLS из tree-sitter.
4. **Разделение committed index и dirty worktree** (серия ADR `ADR_SOURCE_SNAPSHOT_GATED_GRAPH_AUTHORITY.md`, `ADR_COMMITTED_NAVIGATION_READS.md`) перекликается с будущим Git overlay фазы 3, но у навигатора другая предметность и in-memory revision. Только идея, не LadybugDB generations.

Словарь рёбер `CALLS`/`IMPORTS`/`EXTENDS` для Jmix-модели почти бесполезен: навигатору нужны namespaces вроде `entityName` / `viewId` / `message` / `table` (DESIGN §4). Тащить схему LadybugDB не стоит.

Опциональный **companion** «поставить OntoIndex рядом, чтобы агент видел Java call graph» я не рекомендую в текущих фазах: цена установки, AGPL при распространении вместе с навигатором, запись skills, пересечение MCP, польза для Jmix-навигации сомнительна без XML. Если когда-нибудь Станислав сам захочет попробовать на одном репозитории — это личный эксперимент, не часть продукта.

## 11. Предложение в DESIGN / ROADMAP

Документы **не правились**. Если решите зафиксировать вывод, достаточно двух коротких вставок.

**ROADMAP.md**, в секцию «Параллельно, вне кода» (рядом с аудитом вендорских скиллов), не в фазы 0–4 и не в отдельную задачу реализации:

> - OntoIndex ([ontograph/ontoindex](https://github.com/ontograph/ontoindex), разбор `docs/research/vendor-skills/ontoindex.md`) оценён и **как зависимость / MCP-бэкенд не берётся**: AGPL-3.0-or-later, нет разбора XML и Jmix-артефактов, граф универсальный (вызовы/импорты/HTTP-роуты), не entity/view/role. На фазе 2 MCP можно перенять только идеи контракта (компактные facade-tools, явный stale/notReady относительно git, позже impact), без кода OntoIndex и без LadybugDB.

**DESIGN.md**, короткий абзац в конце §9.2 (после слов про standalone stdio) или в §12 «Риски»:

> Универсальный code-graph (в частности OntoIndex: tree-sitter + LadybugDB + MCP) **не заменяет** GraphStore и read-only tools навигатора. Предметные `find_entity` / `get_entity_context` / `check_consistency` остаются контрактом своего core. Из внешних систем допустимо заимствовать форму ответа (revision, stale/notReady, лимиты, позже blast-radius), но не рантайм, не схему узлов Class/Method/Route и не write-tools. Связывание с AGPL-3.0-or-later кодом не планируется.

В фазы 0–1 и в pre-MVP это не класть. ArchUnit в backlog уже про проверки в самом Jmix-проекте — к OntoIndex отношения не имеет.

## 12. Ограничения этого обзора

- Смотрел исходники, манифесты, README/ARCHITECTURE/NOTICE и GitHub API на SHA `7e5c6fbc12ead1cce4082164a97d841d0410d14a`. Не устанавливал CLI, не индексировал Jmix-проект, не гонял тесты и бенчмарки, не открывал wiki.
- Не измерял время/память analyze на реальном репозитории и полноту Java-разрешения (wildcard imports, annotation parameters, records, Java 21/25).
- Юридический статус AGPL для Marketplace-расширения — оценка риска, не консультация.
- Расхождение README (релиз 2.2.1) и GitHub Releases (3.2.3) фиксирую как есть; поведение 3.2.3 + незарелизенных коммитов после 18.11.2026 описываю по дереву HEAD.
