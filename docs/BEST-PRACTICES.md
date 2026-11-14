# Jmix 3.x: структура проекта для агентного кодинга

Автор: Станислав Макаров. Проверено 11.11.2026, Europe/Moscow (UTC+3). Это **предлагаемый стандарт проекта**, не обязательная структура Jmix и не автоматический рефакторинг. Cursor пишет код; Navigator показывает границы, контекст и нарушения. BPMN — **out of scope**.

## 1. Основание: что действительно есть в репозиториях

Читались GitHub tree, settings/build-файлы, конфигурации и указанные документы, без запуска приложений/Gradle и без проверки поведения в runtime. Default branches: Domus и agentic-enterprise — `master`, llm-connection — `main`. Commit SHA (дополнительно подтверждены `get_commit`): Domus `16019ce7c9ff0755bcf1cd23abb30a168ce36412`, agentic `8243c1b8f42f0f6d103febb4edc5c716e0328253`, llm `8b07f83e4aced68597723562bc4c23d576e55974`; все tree ответы без truncation. Факты ниже отделены от рекомендаций.

| Репозиторий / источник | Наблюдение |
|---|---|
| Domus: [`settings.gradle`][D-settings], [`domus-common/settings.gradle`][D-common-settings] | Четыре `includeBuild`: admin/backend/common/telegram. Внутри common — два Gradle project: функциональный `domus-common` и starter. Это **не** четыре subproject одного Gradle build. Root [`build.gradle`][D-root] только помечает composite и задаёт IDEA Java 21; версии Jmix объявлены ниже. |
| Domus: [`docs/architecture.md`][D-arch] | Backend владеет семейными данными/доменом/REST/OAuth; Telegram и admin — отдельные приложения-клиенты через HTTP, у Telegram отдельная БД UI-состояния. Admin использует RestDataStore. Это заявленная архитектура, не результат runtime-аудита. |
| Domus: [`domus-backend/build.gradle`][D-backend], [`domus-admin/build.gradle`][D-admin], [`domus-telegram/build.gradle`][D-telegram] | Plugin/BOM **2.8.2**, Java 21; все используют `com.company.domus:domus-common-starter:0.5.1-SNAPSHOT`. Backend/telegram исключают FlowUI/Vaadin. |
| Domus: [`domus-common/domus-common/build.gradle`][D-common], [`…/domus-common-starter/build.gradle`][D-starter] | Plugin/BOM **2.8.1**, не 2.8.2: версия всего composite неоднородна. Common тянет data/eclipselink и field add-ons с UI exclusions; starter экспортирует functional project. |
| Domus: [`DomusCommonConfiguration.java`][D-config], [`DomusCommonAutoConfiguration.java`][D-auto], [`AutoConfiguration.imports`][D-imports] | Jmix config зависит от Core; starter auto-configuration импортирует эту config, зарегистрирована через Boot imports. [`module.properties`][D-module] есть с locales, но в прочитанной main config нет `@PropertySource`: загрузка именно этого файла из неё не подтверждена. |
| Domus: [дерево][D-tree] | `backend/entity/Task.java`, `backend/service/TaskService.java`, `backend/service/points/PointLedgerService.java`, `backend/api/task/`; общий домен частично разложен по слоям, частично по feature. Admin `entity/TaskDto.java` и `view/taskdto/`; common содержит `due/`, `recurrence/`, `attention/`, `enumerated/`. Пути здесь относительно соответствующих `src/main/java/com/company/domus/`. |
| agentic-enterprise: [`settings.gradle`][A-settings], [`addon-org-model/build.gradle`][A-build], [`demo/org-model-demo/build.gradle`][A-demo] | Composite add-ons + demos, plugin/BOM **3.0.2** у проверенных addon/demo. Есть sibling `includeBuild('../digitilius-llm-connection')`, а у root историческое имя `jmix-org-model`. Это не проверка версий каждого включённого build. |
| agentic-enterprise: [дерево][A-tree], [`build.gradle`][A-root] | Существуют отдельные core/flowui/starter и connector modules, root агрегирует задачи included builds. Наличие интеграции в исходниках не означает поддержку BPMN в Navigator. |
| llm-connection: [`settings.gradle`][L-settings], [`build.gradle`][L-build], [`flowui.gradle`][L-flowui] | **3.0.2**, Java 21; core, starter, flowui, flowui-starter, demo. `buildFileName = "${project.name}.gradle"` — нельзя искать только `build.gradle`. FlowUI имеет `api project(':llm-connection-core')`. |
| llm-connection: [`LlmConnectionConfiguration.java`][L-config], [`LlmConnectionFlowuiConfiguration.java`][L-ui-config], [`flowui-starter.gradle`][L-ui-starter] | Два Jmix module: UI явно зависит от core config + FlowuiConfiguration, starter тянет функциональный UI. Core `@ComponentScan` охватывает корневой namespace, UI — дочерний; это повод проверить scan boundaries, а не доказанная ошибка запуска. |

## 2. Что в Domus сохранить, что исправить

**Сохранить:** явного владельца доменных данных (backend), отдельные transport/UI apps, headless ограничения backend/telegram, shared kernel вместо копирования enums/policies, common starter и документацию границ [D-arch]. Папки common `due/recurrence/attention` и backend `service/points`, `api/task` дают опорные feature-группы [D-tree]. UI DTO не считать дублями JPA-сущностей только по похожим именам: RestDataStore — другая граница.

**Исправления, подтверждённые конфигурацией/деревом:**
1. Выровнять plugin/BOM 2.8.1/2.8.2 **внутри текущей линии** до отдельного планирования миграции на 3.x [D-common], [D-starter], [D-backend]. Domus не годится как положительный Jmix 3 fixture.
2. Зафиксировать единый context mapping: `task`, `wish`, `family`, `points`, `notification` сейчас пересекают `entity`, `service`, `api`; не начинать с массового перемещения всех файлов. Сначала явный mapping legacy layout, затем перенос по одному slice [D-tree].
3. Не превращать common в свалку. Чистые enums/value objects/policies отделять от Jmix field-adapter wiring; `common/jmix` и исходники `gr/netmechanics/jmix/...` требуют отмеченного adapter boundary [D-tree], [D-common]. UI exclusions — рабочая защита, но не замена раздельным headless/UI artifacts.
4. Проверить подключение common `module.properties` (locales) и реальную необходимость каждого `dependsOn`: сейчас config объявляет Core, build также включает Data/EclipseLink. Не добавлять зависимости только ради сходства списков: учитываются транзитивность и реально используемые модульные ресурсы [D-config], [D-common].
5. Документировать sibling build prerequisites: `domus-telegram/settings.gradle` требует `../../loom-scenario-engine` [D-tg-settings]; root agentic аналогично ссылается на соседний LLM build [A-settings]. Не считать отсутствие соседней папки отсутствием add-on в published dependencies.
6. Прояснить назначение root `io/`, `gr/`, `META-INF/` из дерева [D-tree]: вне `src/main` они не должны автоматически попадать в модель как код приложения. Без анализа sourceSets не утверждать, что эти файлы компилируются.

Domus — **распределённая** схема с HTTP-клиентами. Не заменять её механически на in-process `admin → backend-core`: это смена deployment/security/data ownership, не уборка packages. Предлагаемый core/flowui split ниже применим к библиотеке или одному приложению, где это соответствует контракту.

## 3. Правила структуры: минимально достаточные модули

| Rule | Рекомендация / проверяемый инвариант |
|---|---|
| BP-01 · ownership | У каждого Entity/service/resources один владелец module/context. Shared — явно назначенный kernel, не второй владелец и не package `common` без контракта. |
| BP-02 · headless core | `<feature>-core`: entities, value objects/enums, application/domain services, repositories/events, entity policies, собственные migrations и model captions. Никаких `com.vaadin`, `io.jmix.flowui` imports/dependencies. Jmix/JPA в core допустимы; это не требование «чистого domain без framework». |
| BP-03 · UI | `<feature>-flowui`: controllers/XML/menu, UI-only components, UI translations, view/menu policies. Зависит от core; core от UI не зависит. Не переносить транзакционную бизнес-операцию в view-controller. |
| BP-04 · adapters | Integration module (`-integration-telegram`, `-connector-erp`, `-rest-api`) зависит от core/API/ports; core не импортирует concrete clients/transport DTO. Составное приложение собирает adapters. Удалённый клиент использует API contract, не persistence backend JAR. |
| BP-05 · activation | Functional add-on + тонкий starter; starter содержит auto-config/imports и зависимости, не бизнес-логику. Отдельный `-flowui-starter` позволяет подключить core без UI. Runnable app/demo — composition root, не зависимость add-on. |
| BP-06 · DAG | Направления compile dependencies, Jmix `dependsOn` и package imports согласованы, без циклов; это **три разных графа**. Зависимость от JAR сама не задаёт всю Jmix module hierarchy. |
| BP-07 · resources | Ресурс принадлежит поставляющему feature module: model captions/migrations — рядом с core, UI keys/menu/XML — рядом с flowui; свойства add-on в именованном `module.properties`. Не копировать одну migration в несколько модулей. |
| BP-08 · predictable packages | Внутри module — domain-first, затем небольшой слой: `<root>.core.orders.entity`, `.orders.app`, `.orders.repository`; UI — `<root>.flowui.orders.view`/`.security`. Одна business context на package subtree, не десятки несвязанных задач в `service`. Legacy `entity/service/view` остаётся допустимым при явном mapping. |
| BP-09 · stable identities | Уникальные module ids/base packages, bean names при необходимости с feature prefix, entity/view/role ids и table prefixes документированы. При переезде сохранять entity/view/role codes, таблицы, Liquibase `(logical path, author, id)`; Java package и message group могут потребовать отдельной миграции ссылок. |
| BP-10 · agent contract | `jmix-navigator.yml` фиксирует modules/contexts/rules/docs; scoped `.cursor/rules/*.mdc` ссылается на канонические пути и acceptance checks. Не использовать несуществующий Jmix API как convention и не переписывать пользовательские rules. |

**Гранулярность:** начинать с одного приложения и domain packages; выносить core/flowui при headless reuse, отдельной поставке или необходимости compile boundary. Не создавать Gradle/add-on module на каждую Entity/таблицу. Несколько контекстов внутри core допустимы; отдельный add-on нужен при самостоятельном контракте/жизненном цикле. Full-stack add-on также поддерживается Jmix [J-addons]; core/flowui — осознанный стандарт команды, не требование framework.

Пример **целевой convention**, не описание готового репозитория:

```text
orders-addon/
  settings.gradle                         # include core, starter, flowui, flowui-starter
  orders-core/src/main/java/com/acme/orders/core/
    OrdersCoreConfiguration.java
    order/entity/Order.java
    order/app/OrderService.java
    order/repository/
    order/security/OrderDataRole.java
  orders-core/src/main/resources/com/acme/orders/core/
    module.properties
    messages_en.properties
    messages_ru.properties
    liquibase/changelog.xml
    liquibase/changelog/...
  orders-flowui/src/main/java/com/acme/orders/flowui/
    OrdersFlowuiConfiguration.java
    order/view/OrderListView.java
    order/security/OrderUiRole.java
  orders-flowui/src/main/resources/com/acme/orders/flowui/
    module.properties
    messages_en.properties
    order/view/order-list-view.xml
    menu.xml
  orders-starter/.../autoconfigure/          # auto-config + AutoConfiguration.imports
  orders-flowui-starter/.../autoconfigure/
  docs/contexts/orders.md
app/                                       # Boot composition root + application.properties
jmix-navigator.yml
.cursor/rules/orders.mdc                    # curated scope / paths / invariants
```

Использовать собственный namespace (пример `com.acme`), а не `io.jmix` для нового собственного кода. `core` и `flowui` — разные base packages; `@ComponentScan` ограничен своим module, а не всем общим родителем. Контроллер и XML — соответствующие package/resource paths; conventional message group следует за package [J-messages]. Интерфейс сервиса нужен для порта/границы/нескольких реализаций, не обязателен для каждого Spring bean. Тесты зеркалят domain packages; интеграционные проверки composition root тестируют активацию add-ons.

**Roles:** entity/attribute и row-level policies — владелец данных/core при наличии security dependency; view/menu policies — UI. Смешанную application role, объединяющую grants разных add-ons, держать в composition/security module, который видит обе стороны. Не ссылаться из core role на concrete UI classes. Row-level и application-specific authorization не выводятся из одного CRUD grant.

## 4. Проверенная механика Jmix 3.0

- **Gradle build ≠ Gradle project ≠ Jmix module ≠ bounded context.** `include` создаёт subprojects, `includeBuild` подключает отдельные builds; composite substitution связывает опубликованные coordinates с локальными project artifacts. Наличие build в workspace ещё не означает dependency; declared coordinates/project references разбирать отдельно. `settings.gradle` LLM задаёт также нестандартные имена build-файлов [L-settings].
- Functional module main configuration имеет `@Configuration`, `@ComponentScan`, `@JmixModule`; `dependsOn` — **configuration classes**, не Maven coordinates/package strings. Default id — package main configuration, уникальность обязательна. API 3.0 default `dependsOn` — `JmixModule.AllModules`, не пустой список [J-api]; scanner обязан отличать специальный случай от явных зависимостей. App с `@SpringBootApplication` помещается после add-ons; порядок влияет на resources/properties/migrations [J-addons].
- Starter поставляет Boot auto-configuration; подключают dependency на starter, functional code приходит транзитивно [J-addons]. Схема `AutoConfiguration.imports → @AutoConfiguration → @Import(module config)` подтверждена Domus [D-imports], [D-auto]. Не делать каждый starter самостоятельным domain context.
- Add-on `module.properties` находится в resource base package и подключается `@PropertySource(name = "<module id>", value = "classpath:/.../module.properties")`; `name` совпадает с Jmix module id. Jmix агрегирует некоторые свойства из модулей (например menu), а не только победителя Spring Environment [J-addons]. Поэтому «effective properties одного app» недостаточно для module resources map.
- Locale bundles — UTF-8 `messages[_<locale>].properties` в resource base package; group/key разделяются `/`. Entity/enum keys привязаны к Java package/class (`com.acme.orders.core.order.entity/Order.status`), XML `msg://key` — к группе view, `msg://group/key` — явно, `msg:///key` — без group. Для дополнительных bundles используется `@MessageSourceBasenames`, не произвольный поиск вложенных `messages` файлов [J-messages]. У каждого core/UI module собственный base bundle; uniqueness/override учитывать по hierarchy, не размножать model captions в UI.
- Root migrations: `src/main/resources/<base_package>/liquibase/changelog.xml`; store property **`main.liquibase.change-log`**, для другого store — `<store>.liquibase.change-log`. Root включает add-on changelogs и свои изменения; add-ons идут до app, includes нужны также для внешнего Liquibase CLI/Gradle [J-db]. Указывать root add-on в его module resources/config и в цепочке app; не предполагать, что наличие любого XML файла автоматически запускает migration.
- При package/module split не переписывать уже применённые changesets и не давать Liquibase применить их второй раз из нового пути: сохранить resource/logical identity либо отдельно спроектировать и проверить переход на существующей БД. Navigator только строит план/evidence, не выполняет migration.

## 5. Что помогает Cursor и что проверять Navigator

1. Перед задачей: выбрать context/module; прочитать его `docs/contexts/*.md`, mapping, public services и EntityContext; создать/править код только в ожидаемых roots. Paths и examples важнее длинной общей «роль архитектора» инструкции.
2. Scoped rule содержит: owner/context, allowed dependencies, canonical source/resource roots, запрещённый UI→core обратный импорт, правила ids/messages/migrations и проверку готовности. Использовать `globs`/scope Cursor rules, а не один огромный alwaysApply-текст на весь composite.
3. После задачи: incremental Diagnostics проверяют BP-01/02/04/06/07/08/09 там, где есть статическое evidence; missing keys/columns — уже общий checks engine. Directory style сам по себе не ошибка Jmix: enforcement convention только после явного выбора preset/config, legacy baseline/suppressions с reason.
4. Static service map показывает `@Service/@Component/@Bean`, bean ids/types, constructor/field injection и известные consumers. Не называть injection полным call graph; qualifiers/profiles/factories/proxies и внешние classes → candidate/unknown. Dynamic lookup — unresolved.
5. Для single-module Studio-layout предлагать **план**, а не перемещать код: inventory → target ownership/core/UI/adapters → prerequisites/dependency changes → пакетные переносы с обновлением XML/keys/scan/roles → сохранение Liquibase identity → маленькие build/test checkpoints → rollback. Отдельно перечислить неизвестные зависимости и manual decisions. Cursor получает Markdown после Preview/Send/Copy по действию пользователя.
6. `.cursorignore` и согласованная profile-aware masking policy действуют на plan/context/MCP/rules, как в [DESIGN.md](DESIGN.md), §9.6. Рекомендации по архитектуре не вводят новые запреты хранения credentials; local admin/admin допустим.

## Источники

Ссылки на проверенные файлы; рекомендуемая структура выше не выдается за их текущее содержимое.

[D-settings]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/settings.gradle
[D-common-settings]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-common/settings.gradle
[D-arch]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/docs/architecture.md
[D-backend]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-backend/build.gradle
[D-admin]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-admin/build.gradle
[D-telegram]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-telegram/build.gradle
[D-common]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-common/domus-common/build.gradle
[D-starter]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-common/domus-common-starter/build.gradle
[D-config]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-common/domus-common/src/main/java/com/company/domus/common/DomusCommonConfiguration.java
[D-auto]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-common/domus-common-starter/src/main/java/com/company/domus/common/autoconfigure/DomusCommonAutoConfiguration.java
[D-imports]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-common/domus-common-starter/src/main/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports
[D-tg-settings]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-telegram/settings.gradle
[D-tree]: https://github.com/stasmakarov/domus-repo/tree/16019ce7c9ff0755bcf1cd23abb30a168ce36412
[A-settings]: https://github.com/stasmakarov/agentic-enterprise/blob/8243c1b8f42f0f6d103febb4edc5c716e0328253/settings.gradle
[A-build]: https://github.com/stasmakarov/agentic-enterprise/blob/8243c1b8f42f0f6d103febb4edc5c716e0328253/addon-org-model/build.gradle
[A-demo]: https://github.com/stasmakarov/agentic-enterprise/blob/8243c1b8f42f0f6d103febb4edc5c716e0328253/demo/org-model-demo/build.gradle
[A-root]: https://github.com/stasmakarov/agentic-enterprise/blob/8243c1b8f42f0f6d103febb4edc5c716e0328253/build.gradle
[A-tree]: https://github.com/stasmakarov/agentic-enterprise/tree/8243c1b8f42f0f6d103febb4edc5c716e0328253
[L-settings]: https://github.com/stasmakarov/digitilius-llm-connection/blob/8b07f83e4aced68597723562bc4c23d576e55974/settings.gradle
[L-build]: https://github.com/stasmakarov/digitilius-llm-connection/blob/8b07f83e4aced68597723562bc4c23d576e55974/build.gradle
[L-flowui]: https://github.com/stasmakarov/digitilius-llm-connection/blob/8b07f83e4aced68597723562bc4c23d576e55974/llm-connection-flowui/llm-connection-flowui.gradle
[L-config]: https://github.com/stasmakarov/digitilius-llm-connection/blob/8b07f83e4aced68597723562bc4c23d576e55974/llm-connection-core/src/main/java/online/digitilius/llmconnection/LlmConnectionConfiguration.java
[L-ui-config]: https://github.com/stasmakarov/digitilius-llm-connection/blob/8b07f83e4aced68597723562bc4c23d576e55974/llm-connection-flowui/src/main/java/online/digitilius/llmconnection/flowui/LlmConnectionFlowuiConfiguration.java
[L-ui-starter]: https://github.com/stasmakarov/digitilius-llm-connection/blob/8b07f83e4aced68597723562bc4c23d576e55974/llm-connection-flowui-starter/llm-connection-flowui-starter.gradle
[J-addons]: https://docs.jmix.io/jmix/3.0/modularity/creating-add-ons.html
[J-api]: https://docs.jmix.io/api/3.0/io/jmix/core/annotation/JmixModule.html
[J-messages]: https://docs.jmix.io/jmix/3.0/localization/message-bundles.html
[J-db]: https://docs.jmix.io/jmix/3.0/data-model/db-migration.html

[D-root]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/build.gradle
[D-module]: https://github.com/stasmakarov/domus-repo/blob/16019ce7c9ff0755bcf1cd23abb30a168ce36412/domus-common/domus-common/src/main/resources/com/company/domus/common/module.properties
