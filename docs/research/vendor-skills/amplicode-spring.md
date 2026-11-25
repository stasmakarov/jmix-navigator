# Amplicode Spring Skills: критический аудит одного набора

**Дата:** 25.11.2026, Europe/Moscow (UTC+3). **Источник:** официальный [`Amplicode/spring-skills`](https://github.com/Amplicode/spring-skills), plugin **0.9.12**. **Зафиксированная ревизия:** [`bf19b3c41423a81dd5c2870c407110df846b56b7`](https://github.com/Amplicode/spring-skills/tree/bf19b3c41423a81dd5c2870c407110df846b56b7) (`main`; commit 06.09.2026 13:25 MSK, исходный штамп `2026-09-06T14:25:16+04:00`). Все ссылки на исходники ниже закреплены на ней. Клон корпуса: `/workspace/vendor-skills-review/src/amplicode-spring-skills`.

Критерии те же, что в [аудите Jmix skills](../jmix-navigator/docs/JMIX-SKILLS-REVIEW.md): вредные директивы (полные прогоны, обязательные плагины/MCP, «skill wins», автозапуск после любого шага), фактические ошибки, вердикты keep/trim/drop, эвристика токенов, доля полезного для практики Станислава (Jmix 3.x в Cursor, без Studio, дешёвые инкрементальные проверки). Формат близок к [vaadin.md](vaadin.md).

## Короткий вывод

**Пакет целиком к Jmix-проектам в Cursor ставить нельзя — ни глобально, ни в репозиторий.** Это toolkit вокруг **Amplicode IntelliJ plugin + Spring MCP**, а не набор автономных Spring-справочников. У 11 из 16 скиллов preflight при отсутствии MCP предписывает **остановить работу и ставить плагин в IDEA**; у `spring-explore` при этом ещё и запрещено читать файлы проекта вручную. Для Jmix 3 это дополнительно вредно: `spring-data-jpa` по умолчанию навязывает **HibernateProxy** и Spring Data `JpaRepository`, не знает EclipseLink, `@JmixEntity` и `DataManager`, а `spring-security-configuration` предлагает новый `@EnableWebSecurity` filter chain рядом с уже существующей Jmix-безопасностью.

Это не аналог «обязательный `clean test` после любой правки» из удалённого `jmix-verify-bootrun`, но свои дорогие автотриггеры есть: `spring-planning` требует прогон тестов после каждого изменения и full suite в конце; `coverage` по умолчанию гоняет unit+integration с `--rerun-tasks` и Docker; `codefmt` должен срабатывать после любого редактирования файлов. «Сделано ради маркетинга» по тексту доказать нельзя:cookbook местами аккуратный, fallback у `spring-data-jdbc` и консольный путь у `run-tests` написаны подробно. Но для текущей практики Станислава полезного, которое можно включить as-is, почти нет.

**Конкретная рекомендация:** не запускать `npx skills add Amplicode/spring-skills -g` и не запускать `install.sh` — он кладёт симлинки всех 16 скиллов в `~/.agents/skills/`, то есть ровно туда, где уже лежат 17 Jmix-скиллов. На Mac ничего не устанавливал. Если понадобится справочник (не живой skill) — читать примеры `kafka-configuration` или Connekt вручную, без подключения SKILL.md. Идею targeted `./gradlew test --tests '…'` из `run-tests` можно перенять в свои rules, сам скилл не ставить.

## 1. Что проверено и как считалось

Полностью прочитаны **16 SKILL.md**, README/README_ru, `CLAUDE.md`, `install.sh`, plugin manifests, все reference-файлы `spring-data-jpa` (включая четыре пустых), `run-tests/references/gradle.md`, `coverage/references/gradle.md`, `mutation-testing/references/usage.md` и `configuration.md` (фрагмент про `check`). Остальные reference/examples/scripts (dto, mapper, crud, security, kafka, jdbc, codefmt, IDE-пути, kts-скрипты) просмотрены по дереву и выборочно по поисковым запросам (Hibernate, EntityManager, Gradle, MCP, Jmix/EclipseLink/DataManager, fallback). Команды, Gradle, PIT, установка плагина и MCP **не исполнялись**. Внешние docs Amplicode не обходились рекурсивно.

Метрика размера: Unicode characters / 4, включая frontmatter и код; **это эвристика, не tokenizer и не расход сессии**. Метаданные discovery обычно доступны до активации; полный SKILL.md — при срабатывании; references — по мере необходимости. Наличие файла на диске не означает его автоматическую загрузку.

- Метаданные 16 навыков (сумма YAML frontmatter без разделителей `---`): **8 000 chars ≈2 000 tokens**.
- Шестнадцать полных SKILL.md: **202 365 chars ≈50 591 tokens**.
- Все 214 файлов под `skills/`: **788 590 chars ≈197 148 tokens**.

В корне репозитория файла `LICENSE` нет. В [`.github/plugin/plugin.json`](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/.github/plugin/plugin.json) указано `"license": "MIT"`. Упоминаний `jmix`, `EclipseLink`, `DataManager`, `@JmixEntity` в корпусе skills нет (совпадения `DataManager` есть только в IntelliJ API `CoverageDataManager` / `ProjectDataManager` внутри kts-скриптов coverage/run-tests).

## 2. Инвентарь и вердикты

Доля полезного — экспертная оценка **для Jmix 3.x в Cursor без Amplicode MCP**, не benchmark. «SKILL» — только `SKILL.md`; «все» — каталог скилла целиком.

| Скилл | Назначение | SKILL ≈tok | все ≈tok | Файлов | Вердикт | Доля полезного | Зависимость |
|---|---|---:|---:|---:|---|---:|---|
| `amplicode-install` | Ставит плагин Amplicode в IDEA/GigaIDE, умеет гасить IDE через SIGTERM | 2 606 | 7 759 | 3 | **drop** | 0% | JetBrains CLI + IDEA |
| `spring-explore` | Обзор Spring Boot проекта через MCP, 6 шагов + повторный цикл | 4 057 | 8 724 | 11 | **drop** | 5% | Spring MCP, без файлового fallback |
| `spring-planning` | План в `docs/plans/`, тесты после каждого шага, auto-commit | 3 697 | 3 697 | 1 | **drop** | 10% | Spring MCP, AskUserQuestion |
| `spring-data-jpa` | Сущности, репозитории, транзакции по конвенциям проекта | 838 | 5 638 | 7 | **drop** | 20% | Spring MCP; 4 reference-файла пустые |
| `spring-data-jdbc` | Aggregates / `AggregateReference` / JDBC-репозитории | 2 887 | 22 686 | 7 | **drop** | 5% | MCP предпочтителен; fallback есть, но стек не Jmix |
| `crud-rest-controller` | `@RestController` CRUD над Spring Data repository | 5 746 | 17 933 | 24 | **drop** | 10% | Spring MCP; In progress |
| `dto-creator` | DTO (class/record/Lombok/Kotlin) | 7 544 | 22 424 | 29 | **drop** | 15% | Spring MCP; In progress |
| `mapper-creator` | MapStruct или ручной конвертер | 5 357 | 20 653 | 43 | **drop** | 15% | Spring MCP; In progress |
| `spring-security-configuration` | `@EnableWebSecurity` + filterChain | 4 310 | 32 940 | 53 | **drop** | 10% | Spring MCP; In progress |
| `kafka-configuration` | `spring.kafka.*` и опциональный `KafkaConfiguration` | 3 977 | 12 259 | 8 | **drop** как skill; справочник вручную — да | 40% как текст, 0% как живой skill без MCP | Spring MCP блокирует |
| `connekt-script-writer` | Kotlin DSL `.connekt.kts` вместо curl | 4 693 | 4 693 | 1 | **drop**, пока в проектах нет Connekt | 10% | нет MCP; навязывает Connekt |
| `codefmt` | Формат через IntelliJ (steroid) или Spotless; после любой правки | 595 | 5 714 | 7 | **drop** | 15% | `steroid_*` или внешний formatter |
| `run-tests` | Gradle-тесты по типу (unit/integration/all) или модулю | 431 | 6 611 | 5 | **drop** как skill; идею targeted `--tests` можно взять | 35% | steroid или консольный Gradle; Haiku-subagent |
| `coverage` | JaCoCo, по умолчанию весь проект, `--rerun-tasks` | 526 | 14 348 | 6 | **drop** | 15% | то же + Docker на `all` |
| `mutation-testing` | Настройка и прогон PIT | 668 | 8 408 | 8 | **drop** | 15% | меняет `build.gradle`, гоняет `./gradlew pitest` |
| `java-debug` | Отладка через IntelliJ Debug MCP | 2 660 | 2 660 | 1 | **drop** | 10% | `intellij-debug` MCP из того же плагина |

**Итого по вердиктам:** 16 drop как устанавливаемый skill; ни одного keep/trim для подключения к Jmix-проектам. Trim имел бы смысл только после вырезания preflight и переписывания под DataManager/EclipseLink — это уже другой артефакт, не «поставить пакет».

## 3. Вредные директивы (H01–H08)

### H01. Hard-stop preflight: нет Amplicode MCP — остановить работу и ставить плагин

Одинаковый блок стоит в `spring-explore`, `spring-planning`, `spring-data-jpa`, `crud-rest-controller`, `dto-creator`, `mapper-creator`, `spring-security-configuration`, `kafka-configuration` (у `java-debug` тот же смысл, но сервер `intellij-debug`). Пример из JPA:

> Before doing anything else, check your tool list for any Spring MCP tool — they are exposed under the `amplicode` MCP server
>
> **If none are available** — stop and invoke the **`amplicode-install`** skill […] It installs the Amplicode plugin
>
> If `amplicode-install` is not registered in your skill list, tell the user […]: *"This skill needs the Amplicode IntelliJ plugin and its MCP server. Install it from https://amplicode.ru/marketplace […]"*

Источник: [skills/spring-data-jpa/SKILL.md:6-12](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/SKILL.md#L6-L12). Тот же stop — [spring-explore:11-17](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-explore/SKILL.md#L11-L17), [kafka-configuration:8-14](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/kafka-configuration/SKILL.md#L8-L14), [dto-creator:9-15](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/dto-creator/SKILL.md#L9-L15) и остальные перечисленные. В Cursor без плагина эти скиллы не деградируют до чтения файлов — они блокируют задачу и толкают установку IDE-плагина.

Исключение: [spring-data-jdbc/SKILL.md:27](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jdbc/SKILL.md#L27) явно разрешает fallback, «если пользователь отказался ставить» или скилла `amplicode-install` нет. У остальных перечисленных такого предложения нет.

README при этом обещает более мягкую модель, чем написано в большинстве SKILL.md:

> If MCP is unavailable, the skill either helps set up Amplicode or falls back to reading files directly when such a fallback is safe for the specific workflow.

Источник: [README.md:76](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/README.md#L76). Для `spring-explore` / `spring-data-jpa` / генераторов это не так — см. H02 и пустые JPA-reference в E01.

### H02. `spring-explore` запрещает смотреть проект иначе, чем через MCP, и триггерится на любую задачу

Trigger в frontmatter:

> or whenever you need to understand the project before starting any task.

Источник: [skills/spring-explore/SKILL.md:6-8](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-explore/SKILL.md#L6-L8).

После выбора путей:

> do NOT search files, glob, or explore the project structure manually. All project information must be obtained exclusively via MCP tools in steps 3–5.

Источник: [skills/spring-explore/SKILL.md:145](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-explore/SKILL.md#L145).

В Cursor без `amplicode` MCP это тупик: скилл сначала останавливается (H01), а если агент всё же дойдёт до шагов 3–5 — ему запрещено открыть `build.gradle` или entity-файл. Дополнительно Step 6 запускает новый цикл при оценке «> 80» ([L300-306](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-explore/SKILL.md#L300-L306)). Jmix-специфику (views, fetch plans, resource roles, `messages_*.properties`) этот обзор и не собирает: в плане только stack/entities/repositories/services/mappers/DTOs/REST.

### H03. `amplicode-install` срабатывает неявно и может закрыть IntelliJ

Frontmatter прямо ставит неявный триггер:

> Also trigger implicitly when another Spring Agent Toolkit skill (`spring-explore`, `spring-data-jpa`, […] `java-debug`) detects that the Amplicode MCP server is not connected and delegates installation to this skill.

Источник: [skills/amplicode-install/SKILL.md:3](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/amplicode-install/SKILL.md#L3).

При согласии на auto-restart:

> **Quit (SIGTERM, never SIGKILL):**
> - macOS / Linux: `kill -TERM <pid>`

и установка:

> `"<exePath>" installPlugins com.haulmont.amplicode https://amplicode.ru/marketplace`

Источник: [skills/amplicode-install/SKILL.md:79-80](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/amplicode-install/SKILL.md#L79-L80), [L96-99](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/amplicode-install/SKILL.md#L96-L99). Есть оговорка не убивать IDE, в чьём терминале работает агент (`hostsCurrentProcess`), и не использовать SIGKILL — это аккуратно. Но для Станислава, у которого проекты в `IdeaProjects` и IDEA наверняка открыта, неявный запуск этого скилла из Cursor неприемлем: закрытие IDE и установка плагина — внешне видимое действие, на которое пользователь в этой задаче не давал согласия.

### H04. `spring-planning`: тесты после каждого изменения и полный suite

В шаблон плана вшито:

> **CRITICAL: every task MUST include new/updated tests** for code changes in that task
> - tests are not optional - they are a required part of the checklist
>
> **CRITICAL: all tests must pass before starting next task** - no exceptions
>
> - run tests after each change

и в финальном task:

> - [ ] run full test suite: `<project test command>`
> - [ ] run e2e tests if project has them
> - [ ] verify test coverage meets project standard

Источник: [skills/spring-planning/SKILL.md:120-129](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L120-L129), [L221-223](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L221-L223).

Это ближайший аналог H01 из Jmix-ревью (обязательный полный прогон), плюс покрытие. При этом шаг 1 предлагает вариант «None (no tests)» ([L55-56](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L55-L56)), а шаблон всё равно говорит, что тесты не опциональны — внутреннее противоречие. План кладётся в `docs/plans/`, а не в принятый `cursor/*.md`; на шаге 3 агент предлагает **сразу закоммитить** план (`Commit plan and start implementing`, [L279-291](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L279-L291)) и обновить `CLAUDE.md` ([L227](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L227)).

### H05. `coverage` сам вызывается «до разработки и после изменения» и всегда перезапускает тесты

Description:

> Use whenever coverage needs to be measured — a user asking to run the coverage report […], and also when the task itself calls for it: recording the starting coverage before development, confirming coverage didn't drop below the committed baseline after a change.

Источник: [skills/coverage/SKILL.md:4-8](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/coverage/SKILL.md#L4-L8).

По умолчанию тип `all`:

> `all` (default) | `jacocoTestReport` | Both suites merged (`test` + `testIntgr`) — what the baseline is expressed in. Needs Docker.

Источник: [skills/coverage/SKILL.md:22](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/coverage/SKILL.md#L22).

Консольный путь требует:

> **`--rerun-tasks` always.** Without it Gradle reports the tests UP-TO-DATE, skips them, and collects no coverage at all.

Источник: [skills/coverage/references/gradle.md:65-66](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/coverage/references/gradle.md#L65-L66). Для Станислава это как раз запрещённый класс работы: полный (и принудительно повторный) Gradle-прогон, часто с Testcontainers/Docker, «на всякий случай» после изменения. Отдельные удачные детали (не запускать gate-таски вроде `jacocoTestCoverageVerification`, удалять stale XML перед прогоном) не отменяют автотриггер.

Похожий автотриггер у `mutation-testing`: «Also use it when the task calls for it: checking test quality rather than coverage» ([SKILL.md:10-11](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/mutation-testing/SKILL.md#L10-L11)), прогон — `./gradlew pitest` ([references/usage.md:12](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/mutation-testing/references/usage.md#L12)). Плюс скилл сам дописывает plugin в build, если PIT ещё нет.

### H06. `codefmt` — после любого редактирования файлов

> This skill is also normally invoked after any editing of files — apply it to the files you just created or changed once the edits are done

Источник: [skills/codefmt/SKILL.md:10-12](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/codefmt/SKILL.md#L10-L12). Предпочтительный путь — `steroid_list_projects` / `steroid_execute_code` внутри IntelliJ ([L26-32](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/codefmt/SKILL.md#L26-L32)). В Cursor это лишний обязательный шаг после каждой правки (в том числе Jmix XML), либо попытка найти Spotless в проекте, где его может не быть.

### H07. Инсталлятор кладёт все скиллы в тот же `~/.agents/skills/`, что и Jmix

> BASE_DIR="$HOME/.agents"
> […]
> AGENTS_SKILLS_DIR="$BASE_DIR/skills"
>
> if [ -L "$target_link" ] || [ -e "$target_link" ]; then
>   rm -rf "$target_link"
> fi
> ln -s "$skill_path" "$target_link"

Источник: [install.sh:9-11](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/install.sh#L9-L11), [L39-L44](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/install.sh#L39-L44). Имена с `jmix-*` не пересекаются, так что текущие 17 симлинков этот цикл сам по себе не сотрёт. Но глобальная установка (`npx skills add Amplicode/spring-skills -g` или этот скрипт) смешает два набора: широкие триггеры `spring-explore` / `spring-data-jpa` / `codefmt` / `coverage` начнут перебивать Jmix-скиллы на обычных задачах «добавь атрибут сущности», «поправь view».

### H08. `spring-data-jpa` срабатывает на любую правку JPA-сущности

> ALWAYS use this skill when adding, removing, or modifying JPA entities, repositories, or projections.

Источник: [skills/spring-data-jpa/SKILL.md:3](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/SKILL.md#L3). Jmix-сущность — это JPA-сущность с `jakarta.persistence.*`. Скилл перехватит работу, которую должны вести `jmix-create-entity` и соседние Jmix-скиллы, и пойдёт в Hibernate-конвенции (см. ниже).

## 4. Фактические ошибки и несовместимость с Jmix 3.x (E01–E08)

### E01. Четыре reference-файла `spring-data-jpa` пустые, но на них ссылается SKILL.md

Файлы размера 0: `references/transaction-conventions.md`, `transaction-rules-impl.md`, `transaction-oregination.md` (опечатка в имени), `repository-conventions.md`. При этом тело скилла требует:

> Otherwise read `references/transaction-conventions.md` and follow all substeps there to detect project conventions.
> 2. Read `references/transaction-rules-impl.md` and follow the rules there when writing or modifying transactional code.

Источник: [skills/spring-data-jpa/SKILL.md:47-48](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/SKILL.md#L47-L48). Разделы про репозитории в SKILL.md нет, хотя description обещает работу с repositories. Скилл в заявленной области транзакций/репозиториев фактически не дописан (статус в README у JPA — «Ready», [README.md:53](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/README.md#L53)).

### E02. Если equals/hashCode в проекте нет — без вопроса ставится HibernateProxy

> Default: manual with HibernateProxy. If no `equals`/`hashCode` implementations are found in the project — confidence is high (90), use the default without asking.

Источник: [skills/spring-data-jpa/references/entity-conventions.md:50](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-conventions.md#L50). Рекомендуемый вариант в опроснике тоже «Manual with HibernateProxy» ([L147](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-conventions.md#L147)). Шаблон кода импортирует `HibernateProxy` / `getHibernateLazyInitializer()` ([entity-rules-impl.md:157-169](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-rules-impl.md#L157-L169)).

В Jmix 3 провайдер — EclipseLink, не Hibernate. Такой `equals` либо не скомпилируется, либо тянет чужой тип в модель. Отдельные разумные правила того же файла (не включать связи в `equals`/`toString`, `FetchType.LAZY`, `Set` вместо `List` у ManyToMany из‑за bag problem, явный `precision`/`scale` у `BigDecimal`) полезны как справочник, но дефолт HibernateProxy делает скилл опасным именно на «типичной» Jmix-сущности, где своего `equals` часто нет.

Другие дефолты того же conventions-файла тоже бьют мимо Jmix: ID «`Long` + `SEQUENCE`» ([L19](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-conventions.md#L19); в rules — [entity-rules-impl.md:27-33](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-rules-impl.md#L27-L33)), Lombok на сущностях «Default: yes» ([L40-41](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-conventions.md#L40-L41)). Типичный Jmix 3 — UUID + `@JmixGeneratedValue` / `@JmixEntity`, чего в корпусе нет.

### E03. «Каждое поле с явным `@Column(name)`» против собственной конвенции implicit naming

> Every field must have `@Column` with explicit `name`:
> […]
> // WRONG — missing explicit column name
> private LocalDate birthDate;

Источник: [entity-rules-impl.md:55-64](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-rules-impl.md#L55-L64). В conventions при этом naming strategy может быть implicit: «does the project rely on JPA Implicit Naming Strategy (names omitted from `@Table`/`@Column`)» ([entity-conventions.md:26](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-conventions.md#L26)). Правила реализации это исключение для полей не проводят — только для `@Table` на классе ([entity-rules-impl.md:10-11](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/references/entity-rules-impl.md#L10-L11)).

### E04. В общем скилле `spring-data-jdbc` зашито «этот проект — Kotlin-first 2.2.20»

> This project is **Kotlin-first** (Kotlin 2.2.20 primary, Java for some modules) — every fallback grep must hit both `*.kt` and `*.java`.

Источник: [skills/spring-data-jdbc/SKILL.md:35](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jdbc/SKILL.md#L35). Это текст конкретного образца (рядом в coverage/run-tests фигурирует `ru.openide.petclinic` и задача `testIntgr`), попавший в общий skill. Для Java/Jmix-проекта утверждение ложно; сам стек Spring Data JDBC к Jmix DataManager/EclipseLink не относится. Скилл честно отправляет `jakarta.persistence.*` в `spring-data-jpa` ([L8](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jdbc/SKILL.md#L8)) — то есть на Jmix-сущности он сам не должен применяться, но fallback-формулировка «Kotlin-first» всё равно ошибочна как общее правило.

### E05. Конвенции OpenIDE/petclinic выдаются за типичный Gradle

`run-tests` и `coverage` как «обычные» имена используют `testIntgr` ([run-tests/SKILL.md:19](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/run-tests/SKILL.md#L19); [coverage/references/gradle.md:57-60](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/coverage/references/gradle.md#L57-L60), пример пакета `ru.openide.petclinic.vet.*`). Есть оговорка сначала смотреть `./gradlew tasks` и спрашивать, если задач несколько — это лучше, чем слепой `clean test`. Но дефолтная таблица и примеры памяти заточены под один образец, не под стандартный Jmix `test` / `integrationTest`.

Оба скилла плюс mutation предписывают субагента `model: "haiku"` ([run-tests/references/gradle.md:65-66](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/run-tests/references/gradle.md#L65-L66)). В Cursor этого примитива нет; `AskUserQuestion` и правки `CLAUDE.md` тоже из другого harness.

### E06. Генераторы REST/DTO/mapper/security ломают Jmix-архитектуру, даже если MCP появится

- CRUD: «backed by a Spring Data repository», дефолтный `basePath` — `/rest` ([crud-rest-controller/SKILL.md:4, 56](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/crud-rest-controller/SKILL.md#L4)). В Jmix `/rest` уже занят Generic REST; доступ к данным идёт через `DataManager`/fetch plans, а не `JpaRepository` (примеры скилла как раз дописывают `JpaRepository` + `JpaSpecificationExecutor` в `examples/_beans/repo-enhance/java.md:13`).
- DTO: пакет по умолчанию «same package as entity» ([dto-creator/SKILL.md:48](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/dto-creator/SKILL.md#L48)); шаг 7 «MUST delegate to `mapper-creator` — never write manual mapping code inline» ([L28](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/dto-creator/SKILL.md#L28)). Пересекается с `jmix-create-dto-entity` и игнорирует Jmix DTO-entity / fetch plans.
- Mapper хотя бы запрещает инжектить `EntityManager` в маппер ([mapper-creator/references/mapstruct-java.md:44-45](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/mapper-creator/references/mapstruct-java.md#L44-L45)) — это здравая оговорка, но сервисный слой всё равно мыслится через «JPA repository».
- Security генерирует `@Configuration @EnableWebSecurity` с `filterChain()` ([spring-security-configuration/SKILL.md:21](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-security-configuration/SKILL.md#L21)). Если находит существующие конфиги — спрашивает, создавать ли ещё один ([L193-196](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-security-configuration/SKILL.md#L193-L196)). В Jmix security config почти всегда уже есть; второй filter chain и роли Spring Security вместо `jmix-create-resource-role` — прямой конфликт. Дефолт авторизации: `anyRequest().authenticated()` ([L39](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-security-configuration/SKILL.md#L39)).

### E07. `spring-planning` детектит JPA по `hibernate-core`

> `spring-boot-starter-data-jpa` / `hibernate-core` → JPA → skill `spring-data-jpa`

Источник: [skills/spring-planning/SKILL.md:248-252](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L248-L252). Jmix 3 сидит на EclipseLink; `hibernate-core` в зависимостях может не быть, а JPA при этом есть. Дальше план всё равно потребует «перед любым кодом сущности активировать `spring-data-jpa`» ([L263](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L263)). Отдельно: шаг 0 обещает уложиться в 30 секунд и запрещает Explore-агента, но сразу зовёт `spring-explore` ([L31-33](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md#L31-L33)) с его шестишаговой MCP-церемонией и возможным повторным циклом.

### E08. Connekt предпочитается curl на любой HTTP-запрос

> wants to make an HTTP request (prefer generating a Connekt script over raw curl commands)

Источник: [skills/connekt-script-writer/SKILL.md:7](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/connekt-script-writer/SKILL.md#L7). Сам cookbook (модель выполнения скрипта, `pathParam`, `then`/`useCase`) выглядит цельным и **не требует MCP**. Но для Jmix-проектов Станислава, где Connekt не принят как стандарт, глобальный скилл будет подменять простой curl/HTTP Client генерацией `.connekt.kts`.

## 5. Пересечения с уже стоящими Jmix-скиллами

Сейчас глобально включены 17 скиллов toolkit v3 (без удалённых `jmix-verify-bootrun`, `jmix-ide-static-analysis`, `jmix-create-service`). Если добавить Amplicode-пакет, конфликты такие:

| Задача в Jmix-проекте | Jmix skill | Что сделает Amplicode, если стоит рядом |
|---|---|---|
| Создать/менять сущность | `jmix-create-entity` | `spring-data-jpa` (ALWAYS) + HibernateProxy, `@Entity` без `@JmixEntity`, возможно Long/SEQUENCE |
| DTO | `jmix-create-dto-entity` | `dto-creator` + обязательный `mapper-creator` (MapStruct), пакет как у entity |
| REST | Generic REST / свои контроллеры | `crud-rest-controller` на `JpaRepository`, путь `/rest` |
| Роли и security | `jmix-create-resource-role` | `spring-security-configuration` — новый `SecurityFilterChain` |
| Понять проект | нет отдельного роутера после отказа от тяжёлых verify-* | `spring-explore` на «любую задачу», только MCP, без views/fetch plans/roles |
| План работы | принятый журнал `cursor/*.md` | `spring-planning` → `docs/plans/` + commit + full test |
| Запустить тесты | `jmix-create-test` (точечно) | `run-tests` / `coverage` / `mutation-testing` с `testIntgr`, `--rerun-tasks`, PIT |

Полезного дополнения, которого нет в Jmix-пакете и которое безопасно включить, я в 16 скиллах не нашёл. Ближе всего — здравые фрагменты JPA hygiene и идея «гонять `test --tests`, а не весь suite»; это стоит держать в своих rules, а не подключать чужой skill с чужим preflight.

## 6. Что поставить, что нет

**Не ставить ничего из пакета в Jmix-проекты и не ставить глобально.** Особенно не запускать:

```bash
npx skills add Amplicode/spring-skills -g
# и
curl -fsSL https://raw.githubusercontent.com/Amplicode/spring-skills/main/install.sh | bash
```

Оба пути рассчитаны на глобальную установку во все агенты, включая `~/.agents/skills/` ([README.md:80-106](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/README.md#L80-L106), [install.sh](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/install.sh)).

**Не адаптировать as-is.** Чтобы `spring-data-jpa` / explore / security стали годны для Jmix, нужно вырезать preflight, добавить файловый fallback, заменить HibernateProxy/JpaRepository на EclipseLink + DataManager + `@JmixEntity`, убрать автотесты/coverage/codefmt-триггеры и сузить description. Это уже свой skill, не «чуть подправить вендорский».

**Можно читать как справочник, не подключая SKILL.md:**

- примеры `kafka-configuration` — если в конкретном проекте появится Kafka; живой skill без MCP всё равно остановится на preflight;
- `connekt-script-writer` — только если решите внедрить Connekt;
- точечные JPA-замечания (LAZY, bag/`List` у ManyToMany, не тащить ассоциации в `equals`/`toString`, явный scale у `BigDecimal`) — цитаты из `entity-rules-impl.md`, без дефолта HibernateProxy;
- из `run-tests` — приём «подобрать Gradle-задачу и сузить `--tests '<glob>'`», без Haiku/steroid и без автозапуска.

**Имеет смысл рассматривать пакет отдельно**, если появится *не-Jmix* Spring Boot проект **и** явно включённый Amplicode MCP в IDEA. Даже тогда не тащить `spring-planning`, `coverage`, `mutation-testing`, `codefmt` и `amplicode-install` с неявным триггером. Это другой разговор, не текущая практика.

Требования самого репозитория это подтверждают: «OpenIDE, IntelliJ IDEA, or GigaIDE with the Amplicode plugin for Spring analysis via MCP» ([README.md:128](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/README.md#L128)). Cursor в этом списке как полноценный host без плагина не предусмотрен.

## 7. Поддержка, свежесть, коммерческий контекст

- Закреплённый commit — **06.09.2026 13:25 MSK**, сообщение про JUnit Platform 6 для PIT. На дату аудита (25.11.2026) это ~2,5 месяца без новых коммитов в этом снимке `main`. Статус части скиллов в README — «In progress» (crud, dto, mapper, security, java-debug).
- Автор манифеста — Haulmont (тот же вендор, что и Jmix). Пакет при этом **ни разу не упоминает Jmix** и заточен под vanilla Spring Boot + Hibernate/Spring Data. Из этого не следует злой умысел; следует только то, что это другой продукт (Amplicode / Spring Agent Toolkit), не «дополнение к Jmix skills».
- Tool lock-in есть и открыто заявлен: навыки «designed to work with the Spring MCP server (provided by the Amplicode IntelliJ plugin)». Плагин ставится с `https://amplicode.ru/marketplace`. Оценка платности Amplicode по этим файлам не делалась: в SKILL.md нет требования купить подписку, но и бесплатность MCP из репозитория не следует.
- Примитивов Claude Code / OpenIDE много: `AskUserQuestion`, auto-memory, `model: "haiku"`, `steroid_*`, `mcp__ide__getDiagnostics`, `CLAUDE.md`. В Cursor они либо отсутствуют, либо работают иначе.

## 8. Ограничения этого обзора

Не запускались Gradle, PIT, install scripts, IDEA, MCP и A/B в Cursor. Не компилировались example-фрагменты dto/mapper/security/crud (их много: десятки шаблонов). Доля полезного и keep/trim/drop — экспертная оценка для заявленного контекста, не benchmark. Проверка «нет упоминаний Jmix/EclipseLink/DataManager» — по `rg` по корпусу skills, не по внешнему сайту Amplicode. Команды из скиллов не исполнялись, issues/PR не открывались, на Mac ничего не ставилось.

## Приложение: размер каждого SKILL.md и каталога

| Путь относительно репозитория | chars | ≈tokens |
|---|---:|---:|
| [skills/amplicode-install/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/amplicode-install/SKILL.md) | 10 424 | 2 606 |
| [skills/codefmt/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/codefmt/SKILL.md) | 2 379 | 595 |
| [skills/connekt-script-writer/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/connekt-script-writer/SKILL.md) | 18 772 | 4 693 |
| [skills/coverage/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/coverage/SKILL.md) | 2 102 | 526 |
| [skills/crud-rest-controller/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/crud-rest-controller/SKILL.md) | 22 984 | 5 746 |
| [skills/dto-creator/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/dto-creator/SKILL.md) | 30 174 | 7 544 |
| [skills/java-debug/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/java-debug/SKILL.md) | 10 641 | 2 660 |
| [skills/kafka-configuration/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/kafka-configuration/SKILL.md) | 15 908 | 3 977 |
| [skills/mapper-creator/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/mapper-creator/SKILL.md) | 21 427 | 5 357 |
| [skills/mutation-testing/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/mutation-testing/SKILL.md) | 2 673 | 668 |
| [skills/run-tests/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/run-tests/SKILL.md) | 1 725 | 431 |
| [skills/spring-data-jdbc/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jdbc/SKILL.md) | 11 548 | 2 887 |
| [skills/spring-data-jpa/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-data-jpa/SKILL.md) | 3 352 | 838 |
| [skills/spring-explore/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-explore/SKILL.md) | 16 229 | 4 057 |
| [skills/spring-planning/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-planning/SKILL.md) | 14 789 | 3 697 |
| [skills/spring-security-configuration/SKILL.md](https://github.com/Amplicode/spring-skills/blob/bf19b3c41423a81dd5c2870c407110df846b56b7/skills/spring-security-configuration/SKILL.md) | 17 238 | 4 310 |
| **Сумма 16 SKILL.md** | **202 365** | **50 591** |
| **Все 214 файлов под skills/** | **788 590** | **197 148** |

Корпус: `/workspace/vendor-skills-review/src/amplicode-spring-skills` на SHA `bf19b3c41423a81dd5c2870c407110df846b56b7`.
