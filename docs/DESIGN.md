# Jmix Navigator — дизайн-документ

**Автор:** Станислав Макаров · **Статус:** проект решения, до реализации  
**Дата:** 11 ноября 2026, Europe/Moscow (UTC+3) · **Целевая версия:** MVP 0.1  
**Дополнено:** 28 ноября 2026 — многомодульная визуализация и модель связей (§4.2, §7.5).

## 1. Назначение и границы

Jmix Navigator — расширение VS Code/Cursor с предметным деревом Jmix-проекта, аналогом навигационной панели Jmix Studio. Оно отвечает на вопросы «где сущность?», «какие у неё экраны и роли?» и открывает исходник на нужной строке. Код создаёт Cursor, не навигатор. **MVP не принимается как клон дерева Studio:** обязательны вертикальный feature-срез, паспорт сущности и цикл «контекст → правка агентом → предметные diagnostics».

### Сводка приоритетов: MVP и backlog

`NEW vs Studio` ниже означает новое **относительно baseline — проектного дерева Studio**: новый способ связать артефакты/проверить результат агента, а не доказанное отсутствие похожей функции во всём IntelliJ/Jmix Studio. `PARITY` — знакомая навигация/редактор, нужные для удобства в Cursor. Реестр ниже и milestones §13 — единый порядок поставки; подробные технические разделы не расширяют MVP.

| Приоритет / этап | Возможность | NEW / PARITY | Почему здесь |
|---|---|---|---|
| P-1 · Пре-MVP | Сканер сущностей/экранов/enum + дерево по типам + Copy entity context, проверка на 3 проектах ([ROADMAP.md](ROADMAP.md)) | PARITY | Проверить парсер и модель до вложений в фичи. |
| P0 · MVP | By-type дерево: Entity/View/Role/Enum/Liquibase/Messages/Menu, переходы | PARITY | Минимальная опора, не цель сама по себе. |
| P0 · MVP | Toggle By type ↔ By feature: entity/business slice | NEW vs Studio | Дешёвая вторая проекция уже построенного графа, сразу видна польза. |
| P0 · MVP | Entity card: атрибуты/связи/views/roles/locales/gaps; блок «Где живёт» текстом | NEW vs Studio | Единый паспорт вместо обхода разных групп. Модуль-владелец, `@ReplaceEntity`, view по модулям — без графа. |
| P0 · MVP | Core Diagnostics: missing message key; не найдено описание колонки в XML changelog | NEW vs Studio | Предметная обратная связь человеку и Cursor Agent после правки. |
| P0 · MVP | Из карточки Preview/Send context, Copy как гарантированный путь | NEW vs Studio | Тот же паспорт становится контекстом агента без MCP-сервера. |
| P1 · MVP+1 | Табличный редактор messages по всем локалям + missing translations | PARITY | Studio умеет локализацию; удобная bundle-таблица в Cursor решает отдельную боль. |
| P1 · MVP+1 | Read-only stdio MCP над общим npm core | NEW vs Studio | После проверки модели предоставить её агенту как tools, без нового сканера. |
| P1 · MVP+1 | Headless CLI для внешнего бота: context / check / tasks / map (§9.9) | NEW vs Studio | Тот же core без VS Code; бот пишет задания по фактам и принимает результат по проверкам. |
| P1 · MVP+1 | Журнал заданий для агента: статус из git, цепочки доработок, хвосты (§9.8) | NEW vs Studio | Дешёвый (frontmatter + git), закрывает реальную боль цикла «бот пишет → Cursor исполняет». |
| P2 · Фаза 1, первой story (ROADMAP 3a) | Карта модулей с типами связей: webview + экспорт Mermaid; appClosure; конфликт view/menu id без вердикта | NEW vs Studio | Первый вид многомодульного проекта (§7.5). Ownership и доказательства рёбер до contexts/rules. |
| P2 · Фаза 1 (ROADMAP 3a–3b) | Contexts config/docs + Architecture Diagnostics по BEST-PRACTICES, в том числе core→flowui и разные BOM в composite; service/consumer view; restructuring plan | NEW vs Studio | Предотвратить неправильную генерацию/перенос core↔flowui, не выполнять рефакторинг. |
| P2 · Фаза 1 | Spring Profiles tree/matrix/picker/opt-in launch | PARITY | Переиспользует grid, но добавляет сложные precedence/launch semantics. |
| P2 · Фаза 1 | Role heat matrix | NEW vs Studio | Использует готовые policies, даёт обзор доступа по всему проекту. |
| P2 · Фаза 1 | Git overlay на дереве/карточке и следующих views | NEW vs Studio | Review результата агента; не просто стандартный SCM file badge. |
| P2 · Фаза 1 | Остальные checks: role/menu gaps; Search/Quartz nodes | NEW vs Studio (checks); PARITY (nodes) | Не задерживать MVP ради полной копии Studio. |
| P2 · Фаза 1 | `.cursor/rules` project map export | NEW vs Studio | Статический counterpart к уже работающему MCP, не нужен для первого цикла. |
| P3 · Фаза 2 (ROADMAP 4) | Срез сущности по модулям (второй вид) + граф связей с группировкой | NEW vs Studio | Соседи свёрнуты по (модуль × роль); фильтр «межмодульные»; полный граф без группировки не показывать. |
| P3 · Фаза 2 (ROADMAP 4) | Mermaid-экспорт карты модулей, среза сущности и ER | PARITY | Тот же срез, что в webview; не замена интерактивному виду. |
| P3 · Фаза 2 | UI navigation map + кандидаты недостижимых views | NEW vs Studio | Требует новых evidence-рёбер навигации, не выводится из одних containers. |
| P3 · Фаза 2 | DB schema timeline по таблицам/changesets | NEW vs Studio | Требует корректной семантики порядка миграций, не сортировки id как даты. |
| P3 · Фаза 2 | YAML write, config consistency, rename literal message usages | PARITY | Более дорогие редакторские/semantic гарантии, отдельные acceptance tests. |
| P4 · Backlog без срока | Architecture metrics: coupling/fan-in/fan-out/cycle trends | NEW vs Studio | После устойчивого ownership/import graph; без ложной «оценки качества» по неполному анализу. |
| P4 · Backlog без срока | Runtime bridge / Dynamic Model snapshot | NEW vs Studio | Новый source↔runtime обзор относительно дерева; нужен отдельный защищённый API. |
| P4 · Backlog без срока | IntelliJ adapter | PARITY | Перенос возможностей, не преимущество первого Cursor-релиза. |

**Нумерация фаз.** В этом документе «MVP / MVP+1 / фаза 1 / фаза 2» — внутренние имена этапов. Соответствие [ROADMAP.md](ROADMAP.md): Пре-MVP = фаза 0; MVP = фаза 1; MVP+1 = фаза 2; «фаза 1» здесь (§4.1, §7.4, §9.3, §9.6, DoD фазы 1) = ROADMAP фаза 3; «фаза 2» здесь (§7.3 графы) = ROADMAP фаза 4. Подфаза ROADMAP 3a — карта модулей, первый вид архитектурного слоя.

**Цели:**
- Работать сразу после открытия исходников: без сборки, JVM, Java LSP и запущенного приложения.
- Явно показать builds/Gradle projects/Jmix modules/add-ons и business contexts; проверять согласованные границы из [BEST-PRACTICES.md](BEST-PRACTICES.md), связывать docs и сервисы с узлами. Предлагать план разделения Studio-layout на core/flowui для Cursor, не перемещать код.
- Собрать единую модель связей; by-type/feature деревья, карточка, проверки и контекст для агента — её потребители, а не отдельные сканеры. Интерактивные графы/карты/матрицы — backlog поверх той же модели, без второго индекса.
- Дать агенту Cursor предметную навигацию: diagnostics после генерации кода, read-only MCP-запросы и создаваемую по команде карту проекта в `.cursor/rules`. Проверки для человека и агента — одна функция, не два валидатора.
- Редактировать локализацию в таблице «ключ × локали» рядом с навигатором, сохраняя обычные `.properties` и аккуратный Git diff; без собственного сервиса перевода.
- Управлять Spring-профилями: видеть файлы/переопределения/`@Profile` beans, сравнивать конфигурацию и явно выбирать профили следующего запуска; не путать статический preview с runtime Environment.
- Обновлять модель после изменения файла, не пересканируя весь проект.
- Явно отличать найденный факт, вывод по соглашению и неразрешённую ссылку.
- Сохранить независимый от VS Code контракт модели для будущего IntelliJ-плагина.

**Вне продукта:** BPMN — parsing, model nodes, diagrams и редактор процессов; наличие BPM add-on в dependencies — только архитектурный факт, не включение этой функции в roadmap.

**Не входит в MVP:** генерация/изменение Java/XML-кода приложения, визуальные дизайнеры экранов/модели, выполнение Gradle, управление БД и миграциями, вычисление эффективных прав пользователя, полное разрешение classpath, анализ произвольного Java-кода. Jmix 1.x/2.x и Classic UI не поддерживаются. Kotlin DSL сборки поддерживается; Kotlin-исходники приложения — отдельная будущая задача, не обещание MVP. Генерация agent rules — отдельный экспорт метаданных после MVP, а не генератор приложения. Табличный редактор messages — ограниченный режим записи ресурсов в MVP+1. В фазе 1 управление профилями добавляет явное редактирование properties/launch config и opt-in запуск; scanner/MCP остаются read-only, навигация не требует Java debugger.

## 2. Область Jmix 3.x и проверенные особенности

Базовая совместимость: **Jmix 3.0**, Java **21/25**, Spring Boot **4.0**, Vaadin **25.1 / Flow UI**; Gradle Groovy и Kotlin DSL. Эти зависимости подтверждены [Release 3.0][1]. JVM пользователя не требуется для работы расширения: это требования самого Jmix-проекта.

| Особенность | Решение |
|---|---|
| `@ListViewTemplate`, `@DetailViewTemplate` | Синтетические View со статусом `generated`, источник — аннотация сущности. Меню синтезируется только при непустом `parentMenu`; наличие шаблона не означает обязательного пункта меню. |
| Нет Java/XML сгенерированного экрана | Клик ведёт к аннотации, не к несуществующему файлу. Не запускать Freemarker и не материализовывать XML. Вычисляемые id/route помечать как вывод по правилам соответствующей minor-версии. |
| Экспериментальный API шаблонов | Версионированный адаптер. Не переносить правила текущей документации автоматически на все 3.x. |
| Dynamic Model add-on | Сущности/поля/экраны, созданные только в runtime, не видны статическому сканеру. Подключение к работающему приложению — поздняя фаза. Не путать с Java-сущностями, присутствующими в исходниках. |
| Search и Quartz | Отдельные группы, как в Studio 3.0. Search: `@JmixEntitySearchIndex`; Quartz: реализации `org.quartz.Job`, а не выдуманная аннотация задания. |
| Новые minor-версии | Таблица возможностей по версии. В текущей документации `@ReadViewTemplate`, `@ReadEntityContainer`, `@PrimaryReadView` отмечены **Since Jmix 3.1**: не считать их API 3.0. Добавлять отдельными тестируемыми адаптерами. |

Версия определяется по BOM и плагину Jmix; расхождение показывается пользователю. Если версия скрыта в недоступной build logic, статус `version unknown`, а не автоматическое признание 3.x. Для 2.x — сообщение «неподдерживаемая версия», без обещания корректности дерева.

## 3. Архитектура

```mermaid
flowchart LR
    FS[Workspace: Java / XML / properties / Gradle] --> H[Host adapter: discovery / watchers / text snapshots]
    H --> Q[Очередь: debounce / отмена / версии файлов]
    Q --> S[Scanner worker: CST Java / XML / properties / Gradle subset]
    S --> F[FileFacts + symbols + pending references]
    F --> R[Resolver + dependency indexes]
    R --> G[GraphStore: atomic revision + delta]
    G --> T[TreeDataProvider: by type / by feature — MVP]
    G --> CARD[Entity card + EntityContext projection — MVP]
    G --> K[Core checks: MVP; расширение — MVP+1 / фаза 1]
    K --> D[VS Code DiagnosticCollection]
    D --> AG[Агент Cursor: обратная связь после правок]
    G --> M[Read-only stdio MCP: MVP+1]
    G --> CLI[Headless CLI: context / check / tasks — MVP+1]
    K --> CLI
    CLI --> BOT[Внешний бот / облачный агент]
    K --> M
    M --> AG
    G --> U[Экспорт project-map.mdc по команде: фаза 1]
    U --> AG
    CARD --> C[Markdown bundle: Preview / Send / Copy — MVP]
    C --> AG
    G --> E[Табличный редактор messages: MVP+1]
    E --> W[WorkspaceEdit: properties / Undo / dirty documents]
    W --> H
    G --> P[Profiles: config matrix / beans / configurable masking — фаза 1]
    P --> W
    P --> L[Выбор следующего запуска: opt-in bootRun / Java debug]
    G --> ARCH[Карта модулей / contexts / services / docs — фаза 1]
    ARCH --> RULES[Architecture rules + restructuring plan — фаза 1]
    RULES --> K
    RULES --> C
    G --> A[Role matrix / Git overlay — фаза 1]
    G --> B[Срез сущности / граф с группировкой / UI map / DB timeline — фаза 2]
    T --> N[Открыть source range]
```

**Границы пакетов:**
- `core/model`: DTO, идентификаторы, индексы, GraphStore, сериализация; без `vscode`, Node FS и объектов парсера.
- `core/scanner`: чистая функция `parse(snapshot, config) → FileFacts`; `java-parser` строит **CST**, из него visitor извлекает только нужные факты. XML — `fast-xml-parser`. Полные деревья разбора не храним.
- `core/resolver`: разрешение ссылок, наследование из доступных исходников, вычисление зависимых рёбер.
- `host/vscode`: discovery, FileSystemWatcher, чтение/открытие документов, worker, команды, настройки, TreeDataProvider.
- `core/architecture` (фаза 1): BuildMap/ModuleMap, `ModuleCoupling`/`appClosure`, config schema `jmix-navigator.yml`, contexts ownership, import/bean-use facts и rule evaluator; queries/plan builder без IDE/codegen. Карта модулей — webview host + Mermaid из того же запроса.
- `core/queries`, `core/checks`, `core/context`: запросы к снимку, единые consistency checks и сборщик контекстного пакета; без IDE-зависимостей. `core/config` добавляет ordered config documents/profile expressions, bounded static resolution и общую profile-aware masking policy для таблицы/MCP/chat и `.cursorignore` export filter (§9.6).
- `host/cli` (MVP+1): headless CLI `jmix-navigator` для внешних ботов и облачных агентов — `summary/find/context/check/map/tasks/mcp`, `--json` с `schemaVersion` и `--md`; только чтение, те же privacy-фильтры (§9.9).
- `core/tasks` (MVP+1): парсер frontmatter и `## Итог`, цепочки по `parent`, вычисление статуса через интерфейс `GitFacts`; без vscode (§9.8).
- `host/mcp`: read-only MCP tools, stdio lifecycle, schema validation и лимиты; `host/vscode` также публикует результаты checks как diagnostics.
- `features/*`: дерево, ручные команды и messages grid; экспорт rules использует модель, а не повторный скан. `core/properties` хранит lossless token/range index и строит минимальные text patches; применяет их только `host/vscode` через WorkspaceEdit, не GraphStore и не MCP.

**Упаковка:** выделить scanner + resolver + model + queries/checks/context в отдельный npm-пакет `jmix-navigator-core` (рабочее имя, доступность имени ещё проверить). Extension и Node MCP server используют одну закреплённую версию пакета и DTO schema; core не требует установленного расширения. Общее npm-ядро означает общий код и семантику, **не общую память процессов**.

Ввод/вывод core — JSON-совместимые данные. В будущем IntelliJ может реализовать сканер через PSI и выдавать тот же DTO либо использовать отдельный процесс core. Общий контракт переносим; TypeScript-код не объявляется непосредственно исполняемым на JVM. Собственный LSP не нужен; MCP использует свой стандартный JSON-RPC transport. Для IntelliJ переиспользуются DTO/алгоритмы либо отдельный Node process, а не npm-пакет напрямую в JVM.

## 4. Модель проекта

Граф хранится в памяти, дерево — только его проекция. В фазе 1 (ROADMAP фаза 3) архитектурный слой (§7.4) различает Gradle build/project, Jmix module и business context; не переиспользовать один ModuleId для всех этих понятий. Контекст проекта (`ProjectInfo`, модули, source/resource roots, зависимости, stores) хранится отдельно от предметных узлов.

**Идентичность:** сущность — workspace/module + FQN; атрибут — id владельца + имя; view — module + FQN контроллера либо id шаблона; role/enum/index/job — module + FQN. Jmix entity name, view id, role code — отдельные индексируемые символы: совпадения не должны затирать узлы. Changeset: changelog logical path + author + id; message: bundle + locale + key; menu: descriptor + структурный путь/id. Переименование символа — удаление/добавление с переразрешением потребителей.

Ниже эскиз контракта, не готовая реализация:

```ts
type NodeId = string;
type ModuleId = string;
interface SourceRange {
  uri: string;                       // URI, не vscode.Uri
  start: { line: number; character: number }; // 0-based, UTF-16
  end: { line: number; character: number };   // exclusive
}
interface Ref {
  namespace: 'javaType' | 'entityName' | 'viewId' | 'menuId' |
             'message' | 'table' | 'column' | 'resource' |
             'profile' | 'bean' | 'configDocument' | 'configProperty';
  symbol: string;
  moduleId: ModuleId;
  state: 'resolved' | 'unresolved' | 'ambiguous' | 'external';
  targetId?: NodeId;
  candidates?: NodeId[];
  reason?: string;
}
interface Attribute {
  id: NodeId;
  name: string;
  javaType: string;
  column?: string;                   // только известное имя
  persistence: 'persistent' | 'transient' | 'unknown';
  relation?: { kind: 'oneToOne' | 'manyToOne' | 'oneToMany' |
                    'manyToMany' | 'embedded';
               target: Ref; mappedBy?: string; composition: boolean };
  declaredIn: NodeId;
  source: SourceRange;
}
interface Policy {
  kind: 'entity' | 'attribute' | 'view' | 'menu' | 'specific' |
        'rowJpql' | 'rowPredicate';
  targets: Ref[];
  actions: string[];
  attributes?: string[];
  expression?: string;               // opaque, не исполняется
  source: SourceRange;
}
// Расширения фазы 1: display формируется по выбранной политике, не по запрету secrets.
type ConfigDisplayValue =
  | { state: 'visible' | 'reference'; text: string }
  | { state: 'masked' | 'unknown'; reason: string };
interface NodeData {
  Entity: { fqn: string; entityName?: string;
            flavor: 'jpa' | 'jmix' | 'mappedSuperclass' | 'embeddable';
            table?: { store: string; schema?: string; name: string };
            extends?: Ref; replaces?: Ref; attributes: Attribute[] };
  View: { viewId?: string; controllerFqn?: string; descriptor?: Ref;
          route?: string; mode: 'list' | 'detail' | 'read' | 'other';
          containers: { id: string; entity: Ref; collection: boolean }[];
          template?: { kind: 'list' | 'detail' | 'read'; path?: string } };
  Role: { fqn: string; code?: string; name?: string;
          roleType: 'resource' | 'rowLevel'; scopes: string[];
          parents: Ref[]; policies: Policy[] };
  Enum: { fqn: string; idType?: string;
          values: { name: string; persistedId?: string | number;
                    source: SourceRange }[] };
  Changeset: { id: string; author: string; logicalFilePath: string;
               contexts?: string; labels?: string; operations: string[] };
  MessageKey: { bundle: string; locale: string; key: string; value: string };
  MenuItem: { menuId?: string; parent?: Ref; title?: string;
              view?: Ref; action?: string; order: number };
  SearchIndex: { fqn: string; entity: Ref; indexName?: string;
                 includes: string[]; excludes: string[]; manual: boolean };
  QuartzJob: { fqn: string; implementation: Ref;
               registration: 'unknown' | 'static'; cron?: string };
  Profile: { name: string; groupMembers: Ref[]; declarations: SourceRange[] };
  ConfigDocument: { uri: string; ordinal: number;
    format: 'properties' | 'yaml'; location: string; sourceOrder?: number;
    filenameProfile?: string; onProfile?: string; onCloudPlatform?: string;
    active?: string[]; defaults?: string[]; includes: string[];
    groups: Record<string, string[]>; imports: Ref[] };
  ConfigProperty: { key: string; document: Ref; display: ConfigDisplayValue;
    sourceProfile?: string;           // filenameProfile, не selected active profile
    sensitivity: 'public' | 'secret' | 'unknown'; placeholderRefs: Ref[] };
  SpringBean: { fqn: string; method?: string; profileExpressions: string[];
    enclosingConfig?: Ref; registration: 'component' | 'beanMethod' |
    'configuration' | 'configurationProperties'; conditional: boolean };
  ExternalType: { fqn: string; coordinates?: string;
    kind?: 'entity' | 'view' | 'interface' | 'other' };

}
type NodeKind = keyof NodeData;
type ProjectNode = { [K in NodeKind]: {
  id: NodeId; kind: K; moduleId: ModuleId; label: string;
  origin: 'source' | 'generated' | 'runtime';
  sourceSet?: 'main' | 'test';       // тестовые факты не смешиваются с production
  sources: SourceRange[];            // Java + XML, если есть
  ownerUri: string;                  // владелец факта/жизненного цикла
  health: 'ok' | 'partial' | 'stale';
  data: NodeData[K];
} }[NodeKind];
interface Edge {
  id: string;
  kind: 'extends' | 'relatesTo' | 'edits' | 'lists' | 'reads' | 'uses' |
        'grants' | 'restricts' | 'touches' | 'labels' | 'opens' | 'indexes' |
        'declaresProperty' | 'overrides' | 'activates' | 'requiresProfile' |
        'navigatesTo' | 'opensDialog' | // фаза 2 (ROADMAP 4), не call graph MVP
        'replacesEntity' | 'overridesView' | 'implements' | 'listensTo';
        // overrides — только профили конфигурации, не view/entity
  from: NodeId;
  target: Ref;
  ownerUri: string;                  // файл, породивший ссылку
  source: SourceRange;              // доказательство связи
  certainty: 'explicit' | 'derived' | 'heuristic';
  details?: Record<string, string | string[]>;
}
interface FileFacts {
  uri: string;
  contentHash: string;
  revision: number;
  nodes: ProjectNode[];
  edges: Edge[];
  exportedSymbols: string[];
  dependencies: string[];            // файлы/символы, включая unresolved
  issues: { message: string; source?: SourceRange }[];
}
```

Таблицы/колонки в MVP — адресуемые символы (`store/schema/table[/column]`), не искусственные Entity. Поэтому `touches` может быть разрешено в каталоге схемы без `targetId` предметного узла. Атрибуты адресуются собственным id внутри Entity, что позволяет связывать колонки и message keys с конкретным полем. Политики с `*` хранятся как шаблоны и раскрываются запросом: не создавать N×M рёбер на каждый wildcard.

Profile id = module + name; ConfigDocument = URI + ordinal логического документа; ConfigProperty = document id + key + occurrence; SpringBean = module + FQN [+ method signature]. Повторы между логическими documents допустимы; ambiguous duplicates внутри одного документа отмечаются отдельно. `overrides` вычисляется для конкретного ordered profile selection/source plan, а не считается вечным ребром всех профилей. Выбор следующего запуска хранится в host settings, не в Profile node; raw config text остаётся в локальном text store; DTO/context формируются по `maskSecrets` и `.cursorignore`, без скрытого запрета открытых local/dev значений.

Карточка/feature-tree используют общий `EntityContext` query DTO: entity/attributes, related node ids и evidence edges, role policy summaries, messages-by-locale, changesets/menu и findings для одной modelRevision. DTO — проекция, не новый source node; MCP и Markdown serializer переиспользуют её. Для UI map в фазе 2 добавить `navigatesTo`/`opensDialog` edges с `sourceKind` (Java call / action / renderer), openMode и certainty. Git overlay хранится отдельно от source graph: base/head/worktree refs + node/range status, чтобы одна модель не зависела от выбранной ветки сравнения.

Индексы: `profilesByModule`, `configDocumentsByUri`, `propertiesByKey`, `beansByProfileExpression` и `nodesById`, `nodesByKind`, `symbols`, `factsByFile`, `outgoing`, `incoming`, `referencesBySymbol`, `dependentsByFile`, `tableColumns`, `messagesByBundleLocale`. Состояние unresolved — часть модели, не исключение. Узел с наследованием из аддона остаётся полезным, даже если базовый тип недоступен. `Ref.state = external` может указывать на `ExternalType`.

### 4.1. Архитектурная проекция — фаза 1 (ROADMAP фаза 3)

Эскиз дополняет ProjectInfo; `ModuleId` предметных узлов ссылается на Gradle project внутри build, а Jmix module ids и contexts хранятся отдельно. Это не четыре одинаковых вида «модулей».

```ts
interface GradleBuildInfo {
  id: string; rootUri: string; settings?: SourceRange;
  includes: { targetBuildId?: string; path: string; source: SourceRange;
              state: 'resolved' | 'external' | 'unresolved' }[];
}
interface GradleModuleInfo {
  id: ModuleId; buildId: string; projectPath: string; buildFile?: SourceRange;
  sourceRoots: string[]; resourceRoots: string[]; coordinates?: string;
  role: 'core' | 'flowui' | 'integration' | 'starter' | 'app' | 'unknown';
  // role — по зависимостям (flowui-starter, @JmixModule dependsOn FlowuiConfiguration),
  // не по суффиксу имени модуля; coordinates = group + archivesName (подмена includeBuild)
}
interface JmixModuleInfo {
  id: string; owner: ModuleId; configFqn: string; source: SourceRange;
  dependsOn: Ref[]; allModules: boolean; // API default != empty explicit list
  propertySources: { uri: string; name?: string; source: SourceRange }[];
}
interface ContextInfo {
  id: string; modules: ModuleId[]; packagePatterns: string[]; docs: string[];
  origin: 'explicit' | 'draft'; source?: SourceRange;
}
interface ArchitectureEdge {
  from: string; to?: string;
  kind: 'includesBuild' | 'includesProject' | 'gradleDependsOn' |
        'jmixDependsOn' | 'importsType' | 'injectsBean' | 'documents';
  source: SourceRange; certainty: 'explicit' | 'inferred' | 'unresolved';
}
```

SpringBean из общей модели расширяется `stereotype`, `declaredType`, bean names/qualifiers и factory source; consumers — отдельные evidence edges. Module/context ownership — индекс по source root/package, не угадывание из Maven group. Profiles и service map используют один bean index; архитектурные nodes/edges входят в ту же atomic revision, но Gradle/Jmix/import edges не смешиваются в один DAG.

### 4.2. Многомодульные связи и проекции

`replacesEntity` — `@ReplaceEntity`, отдельно от `extends` (часто есть оба). `overridesView` — два и более View с одним `viewId` или route внутри одного `appClosure`; ребро идёт вдоль известного `extends`. `implements` — класс реализует интерфейс, в том числе SPI (объявлен в модуле A, реализация в B). `listensTo` — `@EventListener` / `@TransactionalEventListener` → тип события или сущность.

**Не определяется статически.** Какой view «победит» при одинаковом id и как Jmix склеит несколько `menu.xml` с одним id — решает рантайм, исходников платформы для этого недостаточно. Показывать все кандидаты (`Ref.state = ambiguous`, `candidates[]`, без выбранного `targetId`) как **конфликт без вердикта**, не угадывать победителя.

`appClosure(module)` — производный запрос, не узел: замыкание Gradle-зависимостей модуля с `role: app` плюс он сам. Дубли view id / route / menu id / entity name — конфликт только внутри одного замыкания; копии в другом приложении того же composite не смешиваются. `ModuleCoupling{from,to,countsByKind,evidence[]}` — такой же запрос, как `EntityContext`: данные для карты модулей (§7.5), не отдельные source-nodes. `sourceSet` отсекает test от production-связей и ложных дублей.

## 5. Правила сканирования

### 5.1. Проект, модули и Java

Discovery MVP — перечисление roots, не полная архитектурная карта (§7.4). Читает `settings.gradle(.kts)`, `build.gradle(.kts)`, `gradle.properties`, application properties и стандартные source/resource roots. `include`/`includeBuild` с литеральными путями позволяют обнаружить обычные multi-module/composite проекты. Локальные доступные модули разрешаются; бинарные аддоны — только координаты зависимости и внешние ссылки. Не скачивать JAR и исходники автоматически.

Gradle не исполняется: распознаём ограниченные декларативные формы plugin/BOM/dependencies и простые ссылки на свойства. Межбилдовые зависимости composite идут по координатам: сопоставлять `group` + `base.archivesName` с included build, не только `project(...)`. Файлы `._*` (AppleDouble) пропускать. `group` **не равен** базовому Java-пакету. Пакеты берём из `package` исходников, конфигурацию сканирования — из явно распознанных аннотаций/настроек. Для сложной build logic, version catalog, нестандартных roots — настройки пользователя и статус частичного discovery, без догадок. `application-*.properties` читаются как варианты; неизвестный активный профиль не даёт права выбрать единственную эффективную конфигурацию. YAML-конфигурация не входит в первый MVP; в фазе 1 profiles добавляет чтение YAML с source ranges, запись YAML остаётся отдельной поздней задачей (§9.6).

Java resolver учитывает package, явные imports, FQN, типы в том же пакете и доступные локальные символы. Wildcard imports и наследование разрешаются только при однозначности. Поддержать строковые/числовые литералы, class literals, enum constants и простые константы `static final` из доступных файлов (например `Role.CODE`), с защитой от циклов. Вычисления методов, Spring runtime и reflection не интерпретировать.

### 5.2. Сущности и перечисления

- Находить `@JmixEntity`, Jakarta `@Entity`, `@MappedSuperclass`, `@Embeddable`; сохранять FQN, явные имена, `@Table`, `@Column`, id, inheritance / `@DiscriminatorColumn`, datastore, признаки transient и composition. `@ReplaceEntity` даёт ребро `replacesEntity` (и обычно `extends`); совпадение таблицы с заменяемой сущностью — ожидаемо, узлы не сливать.
- Читать field/property access: аннотированные getters тоже могут быть атрибутами. Унаследованные поля показывать ссылками на объявляющий тип, не копировать как собственные.
- Связи: `@ManyToOne`, `@OneToMany`, `@OneToOne`, `@ManyToMany`, `@Embedded`/`@EmbeddedId`, class/generic target и `mappedBy`. Не путать коллекцию скаляров с entity relation.
- Не угадывать физические имена таблиц/колонок через неизвестную naming strategy. Неизвестное имя блокирует уверенную проверку схемы, а не порождает ложную ошибку.
- Enum: реализации `EnumClass<T>`, константы и persisted id, если литерально читается из конструктора. Нелитеральный id — unknown; тела `getId()`/`fromId()` не исполняются.

### 5.3. Views и XML

- `@ViewController` задаёт идентификатор; `@Route` необязателен (экран может открываться диалогом). Отсутствие `@ViewDescriptor` не удаляет программно созданный view из дерева. Одинаковый view id / route в нескольких модулях: сохранить все узлы, связать `overridesView` вдоль `extends`, состояние `ambiguous` — конфликт без вердикта, не выбирать победителя.
- `@ViewDescriptor("x.xml")` ищется в resource-пакете контроллера; абсолютный путь с `/` — от корня ресурсов. Сохранять Java- и XML-позиции отдельно.
- XML containers `instance`/`collection` с `class`, вложенные containers с `property`: разрешать через тип владельца. `@EditedEntityContainer` определяет `edits`; остальные контейнеры дают `uses`, а не автоматически `lists`.
- Для `lists` учитывать `StandardListView<T>` и привязку lookup/dataGrid к collection container; `StandardDetailView<T>` и primary-аннотации — дополнительные свидетельства. Несовпадения сохранять как конфликт, не выбирать молча.
- Ссылки `msg://` и пути к ресурсам извлекать без попытки интерпретировать все выражения UI. `extends` дескриптора регистрировать как зависимость, учитывать доступного родителя; внешний родитель — partial.
- Runtime templates порождают synthetic View/MenuItem на основе подтверждённых правил minor-версии. Сохранить исходные параметры; пользовательский `.ftl` не исполнять, точный состав компонентов неизвестен.

### 5.4. Security

`@ResourceRole`/`@RowLevelRole`: код, имя, scopes, superinterfaces, политики методов и повторяемые аннотации. Разбирать `@EntityPolicy`, `@EntityAttributePolicy`, `@ViewPolicy`, `@MenuPolicy`, `@SpecificPolicy`; для row-level — `@JpqlRowLevelPolicy`/`@PredicateRowLevelPolicy` как ограничения с исходным выражением/методом, не как grants.

`entityClass` и `entityName` — разные способы адресации. Наследование ролей учитывается, если родитель доступен. `ALL` и `*` не теряются. Граф показывает **декларации** прав, а не результат авторизации пользователя: runtime-роли, назначения, scopes и row-level predicates могут изменить доступ.

### 5.5. Liquibase

Найти корневые changelog по явно заданным свойствам, а при их отсутствии предложить найденные кандидаты (не объявлять один из них активным). Разбирать XML `include`/`includeAll`, `relativeToChangelogFile`, logical paths, циклы и отсутствующие ресурсы. Для XML — `createTable`, `addColumn`, `renameTable` / прочие `rename*`, `drop*`, constraints и индексы; связи `touches` несут тип операции, store, schema, table, column. `renameTable` обновляет identity таблицы (иначе «не создана» после переименования). Владелец таблицы — модуль `createTable` / `renameTable` в новое имя; `alter` из другого модуля — отдельный finding.

Не выполнять миграции, SQL, preconditions и substitution внешних переменных. SQL/YAML/JSON changelog, custom changes и SQL-блоки в XML — видимые opaque-ресурсы с отметкой «семантика не разобрана». Порядок, contexts, labels, rollback и удаления исключают простое правило «колонка где-то упомянута — значит существует».

### 5.6. Messages и Menu

- `messages*.properties` и дополнительные bundles из `@MessageSourceBasenames`: UTF-8, Java properties escapes/continuations, Unicode escapes, separator rules, позиции ключей и дубликаты. Идентичность включает module/bundle/locale/key; дополнительный lossless index хранит comments, blank lines, separator и raw spans для редактора (§9.5), не только dictionary значений. Fallback и наличие явного перевода — разные признаки.
- `labels`: entity/attribute/enum по соглашениям Jmix и явные `msg://` ссылки из Java/XML/menu. Произвольные строки не объявлять обязательными локализуемыми ключами. Динамическая сборка ключа — unknown.
- `menu.xml` и явно настроенные menu descriptors: сохранять вложенность, порядок, id, title и view target; действия bean/URL показывать без ложного `opens View`. Меню аддонов и merge-конфигурация могут быть недоступны; не изображать статическое дерево как точное runtime-меню. Одинаковый menu id в аддоне и приложении внутри одного `appClosure` — конфликт без вердикта, не угадывать результат склейки.

### 5.7. Search и Quartz

- Search (PARITY, фаза 1): интерфейс с `@JmixEntitySearchIndex(entity=...)`, `indexName`, `@AutoMappedField` include/exclude; `@ManualMappingDefinition` означает programmatic mapping. В последнем случае не выдавать аннотационные поля за эффективную схему; тело mapping — opaque. Ребро `indexes → Entity`.
- Quartz (PARITY, фаза 1): классы, реализующие `org.quartz.Job`, включая разрешаемое локальное наследование. Не входит в MVP. Наличие класса не означает регистрацию JobDetail или расписания; cron/триггеры в БД неизвестны. Простые программные регистрации Spring beans — отдельное расширение сканера после MVP.

### 5.8. Позиции и отказоустойчивость

Java positions берутся из CST/token offsets; offsets переводятся в 0-based UTF-16 ranges. Для XML закрепить версию `fast-xml-parser` с проверенной metadata offsets; адаптер позиций не должен полагаться на порядок свойств JS-объекта. Если metadata недостаточно, добавить лексический position index по исходному XML, не regex-парсер структуры. Для properties — собственный position-aware reader.

Синтаксическая ошибка одного файла не останавливает проект. Последние корректные факты можно оставить со `stale`, исключив их из уверенных диагностик; после исправления заменить атомарно. DTD/external entity processing и сетевое чтение XML запрещены; не включать произвольные ресурсы вне workspace без явного разрешения.

## 6. Инкрементальные обновления

1. На старте: discovery → перечисление файлов → разбор по ограниченной очереди → общий symbol index → resolver → первая revision графа. Дерево показывает состояние сканирования и затем доступные группы.
2. `FileSystemWatcher`: `**/*.java`, `**/*.xml`, `**/*.properties`; отдельные watchers на `build.gradle(.kts)` и `settings.gradle(.kts)`; в фазе 1 также обнаруженные custom Gradle filenames, `jmix-navigator.yml`, связанные Markdown docs и starter `AutoConfiguration.imports`; в фазе 1 также `**/application*.yml` / `**/application*.yaml` и явно разрешённые config locations. Изменения config documents инвалидируют profile selection/overrides/config queries, не требуют перепарсинга Java beans. Debounce 200 мс на файл, объединение массовых событий.
3. Снимок файла получает revision/hash. Parse выполняется в worker; результат старой revision отбрасывается. Для открытого документа учитывать `onDidChangeTextDocument` с более длинным debounce и тот же путь обновления: несохранённые правки не должны перетираться watcher-событием диска.
4. Новые `FileFacts` заменяют старые. Удаляются факты и рёбра, **принадлежащие** файлу; обновляется symbol index и разница exported symbols.
5. Переразрешаются ссылки изменённого файла **и потребители изменившихся символов** по reverse index. Это критично: изменение Entity должно обновить чужие View/Role и ранее unresolved ссылки без перепарсинга этих файлов.
6. Изменение view XML обновляет составной View; изменение base class/role, include-changelog, bundle или menu пересчитывает транзитивно зависимые выводы. Защита от циклов обязательна.
7. GraphStore публикует атомарную revision и `GraphDelta`; TreeDataProvider обновляет затронутые ветви, не всё дерево. Идентификаторы tree items стабильны, раскрытие сохраняется.
8. Та же revision поступает в checks/diagnostics, MCP queries и ручной экспорт контекста. Rules не перезаписываются по watcher-событию; при изменениях показывается статус устаревшего экспорта.
9. Delete/rename удаляет старые факты и инвалидирует входящие ссылки. Изменение module roots/build settings требует повторного discovery и иногда полного скана; массовая операция не обязана оставаться локальной.

«Инкрементально» означает разбирать только изменившиеся тексты, а не игнорировать влияние на другие файлы. Полный `Refresh` — обязательный путь восстановления. Persistent cache не нужен для первого MVP; позже — по hash + scanner/schema version, без сериализации CST.

## 7. Дерево и навигация

```text
Jmix Navigator
├─ [workspace / module при нескольких модулях]
│  ├─ Data model
│  │  └─ Customer
│  │     ├─ Attributes → id, name, orders → Order
│  │     ├─ Inherited attributes → BaseEntity [external / unresolved]
│  │     ├─ Views → Customer.list, Customer.detail [generated]
│  │     ├─ Roles → CustomerReader
│  │     └─ Search indexes → CustomerIndexDefinition [фаза 1]
│  ├─ Views → package → view → Controller / Descriptor / Data containers
│  ├─ Security → Resource roles / Row-level roles → Policies
│  ├─ Enums → Status → values
│  ├─ Liquibase → store → changelog → changeset → operations
│  ├─ Messages → bundle → locale → keys [Translation Table: MVP+1]
│  ├─ Menu → hierarchy → items
│  ├─ Search → index definitions [фаза 1]
│  ├─ Quartz → job classes [фаза 1]
│  └─ Profiles [фаза 1]
│     ├─ Base configuration → non-profile files/documents
│     └─ dev [selected for next run]
│        ├─ Files → application-dev.properties / YAML documents
│        ├─ Overrides → server.port → source + overridden declaration
│        └─ @Profile beans → DevConfiguration / bean methods
```

Выше показана целевая by-type структура; **в MVP семь групп до Menu включительно**, Search/Quartz/Profiles добавляются в фазе 1. Корни похожи на Studio по смыслу, без обещания полного совпадения UI. В одном модуле лишний module-level скрыт; сущности группируются по пакету. Пустые группы скрываются настройкой, не меняя модель.

Клик открывает основное объявление; у View доступны отдельные Controller/XML children и контекстная команда второго файла. Атрибут открывает поле/getter, роль — интерфейс/политику, changeset — XML-элемент. `generated` открывает аннотацию сущности. Unresolved показывает исходную ссылку, reason и возможных кандидатов; не пытается открыть несуществующую цель.

Tree item — ссылка на node/attribute/edge, а не копия модели. Вложенные группы под Entity — relation projections: не обходить граф рекурсивно без границы и не создавать циклы Customer → Order → Customer. Tooltip показывает FQN/id, module, происхождение и степень уверенности; неразрешённые связи не должны выглядеть как отсутствие артефакта.

### 7.1. Feature-oriented tree — NEW vs Studio, MVP

Переключатель `By type / By feature` в заголовке, setting `jmixNavigator.treeMode: "type" | "feature"`; режим сохраняется без нового скана. Feature mode: `business module → Entity → Attributes / Views / Roles / Changesets / Messages / Menu`. В MVP бизнес-группа задаётся module/package prefix или явным `featureGroups` mapping (с фазы 1 — канонический `jmix-navigator.yml`, §7.4); не угадывать бизнес-границы по имени класса. Например `Sales → Order → Order.list, Order.detail, OrderReader, createOrderTable, Order.status, menu/orders`.

Общие роли/screens/changesets могут быть ссылками в нескольких slices; сами узлы не дублируются в GraphStore. «Общие / непривязанные» сохраняет generic views, menus и другие артефакты без Entity link. Один и тот же key/table/short name не является достаточным основанием привязки: показывать evidence/ambiguous. Текущая вложенность Entity→Views/Roles в by-type режиме не заменяет полный vertical slice с messages/menu/migrations.

### 7.2. Entity card — NEW vs Studio, MVP

Команда `jmixNavigator.openEntityCard` открывает read-only webview «паспорт»: FQN/entity name/table/store; attributes с Java types/columns; declared/inherited relations; views/controller/XML; roles с явно заявленными CRUD и attribute VIEW/MODIFY; translations per locale; связанные changesets/menu. Gap panel показывает два core findings, missing/empty locale cells и unresolved/partial отдельно — «нет данных» не превращается в «нет доступа/миграции». Это не редактор сущности, не runtime permission calculator и не интерактивный граф.

Блок «Где живёт» (MVP, текстом): модуль-владелец, `@ReplaceEntity` и база, view и меню по модулям, таблица и какие changelog её создают или меняют. Кандидаты с одним view id — списком, без выбранного победителя. Интерактивный срез по модулям — §7.5, не MVP.

Один `EntityContext` DTO/revision используется карточкой, Markdown bundle и будущим MCP. Экспорт применяет `.cursorignore` и согласованную masking policy; исключённые секции явно обозначаются, локальная карточка не обязана скрывать доступные локальные файлы. В MVP — простая таблица/ссылки и badge, без graph layout/inline editing. Webview без CDN, с CSP/экранированием исходных строк и валидацией navigation messages. Из карточки — Preview / Send context / Copy (§9.4); это обязательный агентный сценарий MVP, не отложенная MCP-функция.

### 7.3. Новые структуры/визуализации — backlog поверх графа

| Представление | Этап / отличие | Контракт и границы |
|---|---|---|
| Role heat matrix | Фаза 1 · NEW vs Studio | Roles × Entity/View; entity cells содержат отдельные C/R/U/D индикаторы, view cells — VIEW grant (у view нет CRUD). Цвет + текст/legend, фильтр scope, inherited/wildcard evidence, клик → policy source. Unknown, no-known-grant и row-level restriction различны; не эффективные права пользователя. |
| Git change overlay | Фаза 1 · NEW vs Studio | Общий toggle для by-type/feature дерева, карточки, matrix и следующих graph/maps: added/modified/deleted с range→node mapping. Branch diff относительно выбранного base/merge-base, staged/unstaged/unsaved — отдельные слои, не один «modified». Нет Git/base — без overlay, не ошибка модели. Удалённые узлы — временные ghosts из baseline, не живые source nodes. Цель — review кода агента, не автоматический commit. |
| Карта модулей с типами связей | Фаза 1a (ROADMAP 3a) · NEW vs Studio | Первый вид многомодульного проекта (§7.5). Узлы — Gradle projects (starter'ы можно свернуть). Рёбра типизированы: gradleDependsOn, replacesEntity, extends, overridesView, implements, listensTo, menu→view. Клик по ребру — список evidence. Webview + экспорт Mermaid. Gradle не исполняется. |
| Срез сущности по модулям | Фаза 2 (ROADMAP 4) · NEW vs Studio | Второй вид: соседи одной сущности, свёрнутые по (модуль × роль). Replace, view, меню, таблица/FK/alter, SPI. Текст уже в карточке; граф — здесь. |
| Interactive entity relationship graph | Фаза 2 (ROADMAP 4) · NEW vs Studio | Webview, кандидат renderer — Cytoscape.js. Только с группировкой по модулям и фильтром «межмодульные» / «вокруг сущности». Полный граф проекта без группировки не показывать: на ~100 сущностях он нечитаем. Query depth, node/edge cap, cancellation обязательны; начинать с одного hop. |
| UI navigation map | Фаза 2 · NEW vs Studio | Menu → list → detail плюс view→view переходы; различать navigation/dialog и explicit/derived/unknown targets. Собственный resolver evidence из Java calls, actions/renderers; детали ниже. |
| DB schema timeline | Фаза 2 · NEW vs Studio | Таблица/store/schema → ordered XML changesets и операции create/add/rename/drop; рядом поля Entity без найденного column declaration. Основная ось — порядок changelog/includes, **не лексический id и не выдуманное время выполнения**. Режим «по времени» возможен по optional Git commit dates с provenance (не дата применения в БД); дат нет — только порядок. Contexts/labels/preconditions/SQL opaque означают partial, не точный replay production DB. |
| Mermaid export | Фаза 1a / 2 · PARITY | Статический `.mmd`/Markdown той же проекции, что webview: карта модулей (1a), срез сущности и ER (фаза 2). Local rendering, escaping, тот же unresolved/provenance и export filter. Не замена интерактивному виду. |

**Проверенные механизмы UI Jmix 3.0:** `ViewNavigators.view(...).navigate()`, `.listView(...)`, `.detailView(...)` — navigation; `DialogWindows.view(...).open()`, `.lookup(...)`, `.detail(...)` — dialogs; классы и методы подтверждены API **3.0** [22–23]. Сохранять literal class/viewId и `withViewClass`/`withViewId`, выводить entity default target только по проверенной convention/primary-аннотации и помечать derived. Не выполнять код builder и не строить полный call graph.

XML `list_create` открывает создание в entity detail, `list_edit` — редактирование [24]; dataContainer даёт entity, явные action properties — target/openMode, а не имя action `edit` само по себе. `detailLinkRenderer`/`detailButtonRenderer` введены в Release 3.0 [1]: link открывает detail по route, button — navigation/dialog [25]. Явный renderer viewClass/viewId учитывать, иначе target inferred; отсутствие доступного target — unresolved. Текущие docs Opening Views [26] содержат также API **Since 3.1** (`readView`/`read`): не включать эти механизмы в 3.0 adapter автоматически.

**Unreachable views:** только «нет известного пути от выбранных entry points», не «экран невозможно открыть». Entry points — menu, явно выбранные routes/flows; route допускает deep link без menu, dialog может вызываться динамически, login/main/system/generated требуют исключений. Unknown navigation/bean actions и внешние аддоны делают анализ partial; как уверенная ошибка MVP это не публикуется.

Все новые представления — read-only queries к той же revision. Фильтрация по business slice и Git overlay независима от renderer; role matrix/graph/timeline не добавляют скрытые повторные сканеры. Дополнительные acceptance tests — воспроизводимые edges/source ranges, caps/virtualization, accessibility и отсутствие секретов/ignored snippets в экспорте по согласованной политике.

### 7.4. Архитектурный слой — NEW vs Studio, фаза 1 (ROADMAP фаза 3)

**Основание:** [BEST-PRACTICES.md](BEST-PRACTICES.md), правила BP-01…BP-10; это opt-in convention команды, не обязательный стандарт Jmix. Single-module приложение валидно: предложить структуру и показывать нарушения только явно включённых правил, не требовать дробления ради «чистоты».

**Первый уровень навигации.** В фазе 1 (ROADMAP 3) над обеими проекциями дерева появляется оболочка `Workspace → Build → Gradle project → Context → by-type / feature slice`, плюс ссылки Jmix modules/add-ons/starter activation/dependencies и Docs. Для простого приложения лишние уровни свёрнуты. Например `domus-repo` содержит четыре included **build**, а common внутри — functional/starter **projects**; это не один уровень четырёх Jmix modules. `Architecture → Dependencies` показывает отдельно compile, Jmix hierarchy и package-import links, с переходами к settings/build/config line. В MVP/MVP+1 остаётся простой module/package grouping §7.1. Первый визуальный вид слоя — карта модулей с типами связей (подфаза 3a, §7.5), не скрытая зависимость editor/MCP релиза.

**Discovery без исполнения Gradle.** Читать `settings.gradle(.kts)`: literal `include`, `includeBuild`, `rootProject.name`, простые `projectDir`/`buildFileName`; в частности LLM repo задаёт `<project.name>.gradle`, agentic включает соседний LLM build. Из build files — declared `project(...)`/coordinates, literal version/BOM и распознанное `apply from` внутри разрешённых roots; sourceSets/build logic неизвестны → partial/manual override, не запуск Groovy/Kotlin. `includeBuild` — наличие build, а не доказательство runtime dependency; substitution по coordinates/version/name помечается inferred до подтверждения. Dedupe/cycle guard по realpath; roots вне workspace/sibling — external, до явного добавления не обходить автоматически.

Из Java: `@SpringBootApplication`, `@JmixModule(id, dependsOn)`, `@ComponentScan`, `@PropertySource`; из starter — `AutoConfiguration.imports`, `@AutoConfiguration`/`@Import`. Jmix id default = package config, `dependsOn` — config classes, default `AllModules` сохраняется как special marker [27–28]. Build и Jmix hierarchy не заменяют друг друга. Module resources: base bundles/additional basenames, module.properties/menu/Liquibase roots/include graph; учитывать aggregation Jmix, а не только победителя Spring Environment [27], [29]. Binary-only add-ons — metadata/external, без обещания classpath scan.

**Bounded contexts — explicit `jmix-navigator.yml`.** Versioned schema расширения, **не формат Jmix**, без expressions/includes/network hooks. Минимальный пример:

```yaml
schemaVersion: 1
preset: jmix-core-flowui-v1
modules:
  orders-core:
    root: orders-addon/orders-core
    layer: core
  orders-ui:
    root: orders-addon/orders-flowui
    layer: flowui
contexts:
  orders:
    modules: [orders-core, orders-ui]
    packages: ["com.acme.orders.core.order.**", "com.acme.orders.flowui.order.**"]
    docs: [docs/contexts/orders.md]
rules:
  forbiddenDependencies:
    - from: orders-core
      to: orders-ui
      severity: warning
  contextAccess: publicServicesOnly
```

`modules.*.root` — workspace-relative, точно связывается с Gradle project; schema также допускает явные build/project ids для неоднозначных roots. `contexts.*.modules` ограничивает matching; `packages` — Java package glob, не filesystem path и не произвольный regex. Неоднозначность/overlap → config Diagnostic на YAML, не «последний победил»; unassigned/common сохраняются. Preset — versioned rules extension с формализованными selectors/severity/suppressions, не загрузка инструкций из Markdown. `publicServicesOnly` проверяет только явно отмеченные public-service package/API contracts, без них результат unknown. Suppression содержит rule id, точный scope, reason; edited legacy baseline можно постепенно ужесточать.

**Auto-draft:** по команде предложить module roles и candidate contexts из Gradle roots/domain packages **рядом с** `entity/service/view/security/repository`; имена этих технических слоёв и package `common` не объявлять business contexts автоматически. Legacy layout вроде `entity/Task` + `service/TaskService` + `view/task` допускает явные patterns/точечные ownership overrides; не делить неоднозначный файл молча. Draft помечен inferred, требует preview/подтверждения, не перезаписывает имеющийся YAML. В фазе 1 этот файл становится каноническим: он выше legacy `featureGroups`; при конфликте setting игнорируется с объяснением и предлагается migration preview, без двух конкурирующих maps.

**Architecture Diagnostics — lightweight ArchUnit, не JVM ArchUnit.** Единый checks engine/`DiagnosticCollection`, видимый Cursor Agent и MCP `check_consistency`; без compiler/LSP/runtime. Роль модуля (`core` / `flowui` / …) выводится из зависимостей и `@JmixModule dependsOn`, не из суффикса имени: модуль без `-flowui` в имени может зависеть от Flow UI.

Core subset фазы 1 (ROADMAP 3):
- BP-02/04/06: запрещённый core→UI/adapter dependency/import, в том числе import `io.jmix.flowui` / зависимость от `flowui-starter` из модуля без UI-роли; известный цикл между Gradle projects/explicit Jmix configs или контекстами; static imports/FQN/local types разрешаются в доступных sources. Wildcards, reflection/DI selection и внешние types дают uncertainty, не выдуманный target.
- BP-01/08: файл вне выбранного owner/context, нарушение **настроенного** package/layer contract, overlapping mappings; single-module style сам по себе не defect.
- BP-05/07/09: известные starter/config/imports/PropertySource name/id несоответствия, duplicate module ids, неоднозначный resource owner, **разные явно заявленные plugin/BOM versions в included builds одного composite**; inherited/transitive/AllModules не трактовать как отсутствующий dependsOn. Changelog root/include и message groups проверяются общими checks, не повторным валидатором. Дубли view id / route / menu id / entity name — finding только внутри одного `appClosure`, как конфликт без вердикта.
Каждый finding содержит rule id BP-xx, source evidence и предлагаемый следующий шаг. Пресет не способен доказать отсутствие бизнес-логики в controller по названию метода, полные security guarantees или все implicit type dependencies. Проверка conformance к BEST-PRACTICES — это исполняемые выбранные правила, **не LLM-оценка текста документа**.

**Service layer view.** `Context → Services → Bean → Dependencies / Known consumers / Docs` с line navigation; `@Service/@Component/@Repository/@Configuration` и `@Bean`, constructor/field/setter injection, literal `@Qualifier`/bean names, локальные type references. Profile conditions используют общий bean index §9.6. Meta-annotations/factories/conditional/autoconfiguration/proxies при недоступных исходниках — partial; injection edge ≠ вызов метода, consumer list ≠ полный runtime call graph. Request не требует Java debugger или запущенного Spring.

**Docs → nodes.** Явные paths в context YAML и обычные относительные Markdown links/FQN references связывают `docs/architecture.md`, context notes/ADR с module/entity/service nodes; автоматические candidates требуют подтверждения. Индексировать заголовки/ссылки и bounded snippets, не воспринимать текст как команды агенту. Broken explicit link — finding; отсутствие docs — только opt-in convention. Содержимое документа попадает в bundle только при явном включении, с `.cursorignore`, masking и size limits.

**«План реструктуризации» → Cursor, не codegen.** Команда из module/context открывает read-only Markdown preview: текущая структура и evidence → target core/flowui/adapters → candidate moves и причины → dependency/starter/config/resource changes → сохраняемые entity/view/role ids, table и Liquibase logical identity → tests/checkpoints/rollback → unknown/manual decisions. План рекомендует, не применяет WorkspaceEdit/Gradle/package rename и не генерирует Java/XML; передача через тот же Send/Prepare/Copy. Для Domus отдельно отметить HTTP/deployment boundary: разделение in-process core/flowui не должно незаметно заменить REST клиент прямым доступом к backend entities. Все exports соблюдают действующую `.cursorignore`/masking policy; никаких новых правил secret storage.

**Архитектурные метрики — backlog без даты:** size/coupling, fan-in/fan-out, SCC/cycle trends и ownership coverage по известному static graph. В ответе обязательны coverage/unresolved counts, revision и definition метрики; не публиковать единый «quality score» и не обещать runtime coupling. BPMN/процессный designer отсутствуют и здесь.

### 7.5. Визуализация многомодульных проектов — NEW vs Studio, ROADMAP 3a / 4

Плоское дерево «модуль → тип → элемент» теряет замену сущности, цепочку перекрытия view с одним id, повтор меню аддона в приложении, SPI (интерфейс в A, реализация в B), changelog другого модуля на ту же таблицу и нарушения слоёв. Рендер всех видов ниже — **webview плюс экспорт Mermaid** той же проекции; без исполнения Gradle и без codegen.

1. **Карта модулей с типами связей — первый вид** (фаза 1a / ROADMAP 3a). Узлы — Gradle projects included builds, с размерами (сущности, view, сервисы). Рёбра типизированы (§4.2). Клик по ребру открывает evidence (file + строка). Starter'ы можно свернуть; внешние аддоны — как `ExternalType` / координаты, без обещания исходников.
2. **Срез сущности по модулям — второй вид** (фаза 2 / ROADMAP 4). Сначала текст в карточке (§7.2); затем граф вокруг одной сущности, узлы сгруппированы по (модуль × роль): соседние сущности, view, меню, бины, таблица и её FK/alter, SPI. Пример паттерна: `Employee` и `@ReplaceEntity` `ExtEmployee` на одной таблице, view с тем же id в нескольких модулях.
3. **Полный граф сущностей** — только с группировкой по модулям и фильтром «межмодульные» или «вокруг сущности». Без группировки по умолчанию не открывать.

Статически нельзя решить, какой view побеждает при одинаковом id и как склеиваются меню с одним id: показывать конфликт без вердикта (§4.2). Проверки границ — в движке §7.4 / §9.1: core импортирует Flow UI; разные BOM/plugin в composite.

## 8. Команды и настройки

Эскиз `package.json` для MVP (существование этих API расширения — проектное решение; это не API Jmix):

```json
{
  "name": "jmix-navigator",
  "displayName": "Jmix Navigator",
  "main": "./dist/extension.js",
  "activationEvents": ["onView:jmixNavigator.project"],
  "capabilities": { "untrustedWorkspaces": { "supported": true } },
  "contributes": {
    "viewsContainers": {
      "activitybar": [{
        "id": "jmixNavigator", "title": "Jmix Navigator",
        "icon": "media/jmix-navigator.svg"
      }]
    },
    "views": {
      "jmixNavigator": [{ "id": "jmixNavigator.project", "name": "Project" }]
    },
    "commands": [
      { "command": "jmixNavigator.refresh", "title": "Jmix: Refresh Project" },
      { "command": "jmixNavigator.toggleTreeMode", "title": "Jmix: By Type / By Feature" },
      { "command": "jmixNavigator.openEntityCard", "title": "Jmix: Open Entity Card" },
      { "command": "jmixNavigator.checkConsistency", "title": "Jmix: Check Consistency" },
      { "command": "jmixNavigator.exportContext", "title": "Jmix: Preview Entity Context" },
      { "command": "jmixNavigator.copyContext", "title": "Jmix: Copy Entity Context" },
      { "command": "jmixNavigator.sendContext", "title": "Jmix: Send Entity Context to Chat" },
      { "command": "jmixNavigator.reveal", "title": "Jmix: Reveal Active File" },
      { "command": "jmixNavigator.openSource", "title": "Jmix: Open Source" },
      { "command": "jmixNavigator.openRelated", "title": "Jmix: Open Controller / XML" },
      { "command": "jmixNavigator.showScanStatus", "title": "Jmix: Show Scan Status" }
    ],
    "menus": {
      "view/title": [{
        "command": "jmixNavigator.refresh",
        "when": "view == jmixNavigator.project", "group": "navigation"
      }],
      "view/item/context": [{
        "command": "jmixNavigator.openRelated",
        "when": "view == jmixNavigator.project && viewItem == jmixView"
      }]
    },
    "configuration": {
      "title": "Jmix Navigator",
      "properties": {
        "jmixNavigator.enabled": { "type": "boolean", "default": true },
        "jmixNavigator.treeMode": {
          "type": "string", "enum": ["type", "feature"], "default": "feature"
        },
        "jmixNavigator.featureGroups": {
          "type": "object", "default": {},
          "description": "Business group to Java package prefixes; scoped per module.",
          "additionalProperties": { "type": "array", "items": { "type": "string" } }
        },
        "jmixNavigator.exclude": {
          "type": "array", "items": { "type": "string" },
          "default": ["**/build/**", "**/.gradle/**", "**/.git/**", "**/node_modules/**"]
        },
        "jmixNavigator.sourceRoots": {
          "type": "array", "items": { "type": "string" }, "default": []
        },
        "jmixNavigator.resourceRoots": {
          "type": "array", "items": { "type": "string" }, "default": []
        },
        "jmixNavigator.showEmptyGroups": { "type": "boolean", "default": false },
        "jmixNavigator.showGenerated": { "type": "boolean", "default": true },
        "jmixNavigator.debounceMs": { "type": "integer", "default": 200, "minimum": 50 },
        "jmixNavigator.maxFileSizeKB": { "type": "integer", "default": 2048, "minimum": 1 },
        "jmixNavigator.maskSecrets": {
          "type": "string", "enum": ["off", "sensitiveProfiles", "all"],
          "default": "sensitiveProfiles"
        },
        "jmixNavigator.sensitiveProfiles": {
          "type": "array", "items": { "type": "string" },
          "default": ["prod", "staging"]
        }
      }
    }
  }
}
```

Пустые `sourceRoots`/`resourceRoots` означают auto-discovery; заданные пути дополняют обнаруженные и ограничены workspace. `viewItem == jmixView` соответствует `TreeItem.contextValue` адаптера. `engines.vscode` и `publisher` фиксируются перед сборкой по реальной матрице Cursor/VS Code и зарегистрированному Open VSX namespace, не выдумываются в документе.

Уже в раннем MVP: `jmixNavigator.checkConsistency` и diagnostics по готовым правилам. Для agent-first режима добавить активацию по обнаружению `**/build.gradle` / `**/build.gradle.kts` (`workspaceContains`), чтобы проверки не зависели от открытия TreeView; точность discovery остаётся прежней. В production manifest добавить соответствующие activationEvents; commands выше уже включены.

MVP+1: `jmixNavigator.openMessagesTable` из узла Messages/bundle/key и Command Palette, `jmixNavigator.messages.saveAll` для явно перечисленных dirty bundles; выбранный key открывается выделенной строкой. Обычный клик по ключу по-прежнему открывает исходник. Настройки таблицы: видимые локали, onlyMissing и Unicode escape style; настройки не меняют `available-locales` приложения.

Для profiles в фазе 1: `jmixNavigator.selectProfiles`, `jmixNavigator.openProfileProperties`, `jmixNavigator.runWithProfiles`, `jmixNavigator.createProfileLaunch`. Setting `jmixNavigator.profiles.selected` — упорядоченный список для выбранного module, status bar открывает picker; настройки module/cwd/mainClass и маскирования независимы от Spring application properties. `maskSecrets`/`sensitiveProfiles` одинаково применяются к таблице, MCP и chat context; standalone server принимает ту же явную конфигурацию core (не требует VS Code settings API) и указывает действующую политику в ответах.

Фаза 1: `jmixNavigator.showArchitecture`, `jmixNavigator.draftArchitectureConfig`, `jmixNavigator.showServices`, `jmixNavigator.openLinkedDocs`, `jmixNavigator.planRestructuring`; settings `architecture.enabled`, versioned preset/levels и YAML config path. YAML/Gradle/config/imports/docs watchers обновляют dependent architecture facts в той же очереди; typed YAML parsing с ranges, без custom tags/исполнения. Draft/rules/plan всегда on-demand, без автозаписи.

MVP включает commands Preview/Copy/Send из карточки; `sendContext` в неподдерживаемом host явно открывает preview/copy flow, не притворяется отправкой. MVP+1 добавляет stdio MCP. Фаза 1 — `jmixNavigator.exportCursorRules`, `jmixNavigator.previewCursorRules`; фаза 2 — `jmixNavigator.showRelationshipGraph`, `jmixNavigator.showNavigationMap`, `jmixNavigator.showSchemaTimeline` и `jmixNavigator.exportMermaid`. Настройки: `diagnostics.enabled` и levels/suppressions отдельных правил; `mcp.enabled` (default false), лимиты tools/context; `cursorRules.alwaysApply` (default false). Команда экспорта rules не означает автоматического включения MCP или изменения `.cursor/mcp.json`. Для VS Code provider отдельно вносится `contributes.mcpServerDefinitionProviders` с тем же id, что при регистрации. Прямой Send появляется только при проверенной интеграции с host chat, иначе остаётся явно названный Prepare/Copy action; не использовать недокументированные Cursor commands как обязательную зависимость.

## 9. Функции поверх модели: ранние проверки и следующие фазы

### Навигатор для агента Cursor — поставка по этапам

**MVP:** Entity card/context + два core diagnostics. **MVP+1:** read-only MCP и missing translations вместе с messages editor. **Фаза 1:** architecture/BP checks + module/context/service/docs projection и restructuring plan (§7.4), role/menu checks и `.cursor/rules`. Один checks engine и EntityContext DTO для всех этапов; подробности ниже — не обещание поставить всё в MVP.

#### 9.1. Единые consistency checks → Diagnostics

Core выдаёт findings одной revision; расширение публикует их через **`vscode.languages.createDiagnosticCollection('jmix-navigator')`** [10]. У diagnostic — стабильный `code`, `source = 'Jmix Navigator'`, severity, URI/range и при необходимости related locations; исправление/удаление файла очищает старые записи. Проверять также несохранённые правки и зависимые файлы. Агент Cursor должен получать эту обратную связь через IDE diagnostics, как ошибки линтера после генерации кода; фактическое чтение сторонних diagnostics проверить end-to-end на поддерживаемой версии Cursor. Публикация не гарантирует, что агент автоматически прочтёт каждое предупреждение или запустит исправление; явный `check_consistency` через MCP даёт тот же результат по запросу.

Проверки детерминированны для одной revision. Parse errors и отсутствующие явные ссылки — самостоятельные категории; архитектурные предположения — warning/information с объяснением, не ошибки компиляции.

| Проверка / этап | Условие и ограничение |
|---|---|
| Не найден message key · **MVP** | Известен конкретный ключ и bundle, проверены locale/default fallback. Динамические ключи не диагностировать как missing. |
| Не заполнен перевод · **MVP+1** | Для выбранных обязательных локалей нет явной записи или значение пусто; отдельные codes `translation.missing` / `translation.empty`. Fallback может дать текст в runtime, но не считается готовым переводом; исключения допустимы. Та же выборка питает таблицу и MCP. |
| Нет role policy для view · **фаза 1** | Нет известного UI-scoped grant с учётом наследования и wildcard. Anonymous/system views исключаются. При runtime/внешних ролях — лишь «не найдено в исходниках». |
| Не найдено описание колонки · **MVP**, baseline-aware «новое» · **фаза 1 с Git overlay** | Только persistent поле с известными store/table/column и доступной цепочкой миграций. «Новое» требует baseline/git diff, а не знания одного снимка; без baseline проверка называется «не найдено описание колонки». При opaque SQL/внешних changelogs результат unknown, не категорическая ошибка. |
| Нет пункта меню · **фаза 1** | Только для экранов, для которых ожидается вход через меню (настраивается); detail/dialog/login/system views не обязаны быть в меню. Учитывать generated menu, внешнее merge-меню и bean-навигацию. |
| Core импортирует Flow UI · **фаза 1** | Модуль без UI-роли (по зависимостям, не по суффиксу имени) имеет import `io.jmix.flowui` или зависимость от `flowui-starter`. Evidence — файл/строка импорта или build file. |
| Разные BOM/plugin в composite · **фаза 1** | В двух included builds одного composite явно указаны разные `bomVersion` или версия `jmix-gradle-plugin`. Не выводить версию из транзитивных BOM. |
| Дубль view/menu/entity id в appClosure · **фаза 1** | Одинаковый view id, route, menu id или entity name внутри одного `appClosure`. Показать кандидатов как конфликт без вердикта, не выбирать победителя. Копия в другом приложении composite — не этот finding. |

Наличие template view снимает проверку «нет экрана», но не доказывает корректность прав или меню. Диагностика указывает source range и объяснение; автоматических исправлений/генерации кода нет.

#### 9.2. Read-only MCP server над моделью — NEW vs Studio, MVP+1

Публичные tools — проектируемый контракт Jmix Navigator, не встроенные функции Cursor:

| Tool | Вход / результат |
|---|---|
| `find_entity` | Имя/FQN + optional module → кандидаты с id, paths и состоянием разрешения. Не выбирать неоднозначную цель молча. |
| `get_entity_context` | Entity id + sections/depth/limit → entity + views + controller/XML + roles + messages + changesets; структурированный ответ и Markdown bundle из общего сборщика. |
| `views_for_entity` | Entity id → list/detail/read/uses с evidence, включая generated. |
| `roles_for_view`, `roles_for_entity` | Target id + optional scope → policies, inherited/wildcard grants и ограничения; не эффективные права пользователя. |
| `check_consistency` | Scope + rules + optional baseline → те же findings, что в diagnostics, с ranges и unknown. Не создаёт fixes и не меняет файлы. |
| `list_unresolved` | Module/kind + pagination → ссылки, причины, кандидаты и source ranges. |
| `get_effective_config` | Profile или упорядоченный список + module → static config preview с маскированием по настройке, source/override chain, expanded profiles и unknown sources (§9.6, tool добавляется в фазе 1 с Profiles); не runtime Environment, не читает process env и не запускает приложение. |
| `list_missing_translations` | Module/bundle/locales + includeEmpty + pagination → key, locale, missing/empty, fallback status и paths/ranges. Read-only запрос общей проверки из §9.5; входит в MVP+1. |

Все ответы содержат `schemaVersion`, `modelRevision`, `snapshotSource` (`disk`/`editor`), partial/stale status и признак truncation; списки пагинируются, bundle ограничен размером. Tool ждёт актуального скана до timeout либо явно возвращает `notReady`/stale, а не ложное «ошибок нет». `readOnlyHint: true` — подсказка клиенту, не механизм безопасности; реализация не предоставляет shell, запись, миграции или выполнение кода. Roots, realpath/symlink-проверки и excludes ограничивают выдачу workspace-данными; произвольный file read tool не добавляется. Перед каждым MCP-ответом действует `.cursorignore` filter и единая `maskSecrets` policy (§9.6), в том числе для snippets и производных данных, а не только для целого файла. `.gitignore` сам по себе не запрещает показ/выдачу.

**Варианты запуска и регистрации:**
1. **VS Code extension provider.** В актуальной официальной документации подтверждены **`vscode.lm.registerMcpServerDefinitionProvider`**, `contributes.mcpServerDefinitionProviders`, `McpStdioServerDefinition` и `McpHttpServerDefinition` [11]. Provider регистрирует способ запуска/подключения к серверу, сам по себе не превращает GraphStore в MCP server. Возможны stdio-процесс или Streamable HTTP bridge к живой модели extension; для bridge нужны lifecycle, локальная аутентификация и защита endpoint, он не обязателен для первой версии.
2. **Cursor extension registration.** Документация Cursor называет **`vscode.cursor.mcp.registerServer()`** [12]. Это другой host API, не доказательство полной совместимости с `vscode.lm.registerMcpServerDefinitionProvider`. Поддержку VS Code provider API в конкретных версиях Cursor оставить capability-probe + smoke test; наличие type definitions не равно рабочему handshake. Cursor-specific adapter не должен ломать активацию в VS Code.
3. **Базовый переносимый путь: standalone Node stdio server**, использующий тот же npm core и настроенный в **`.cursor/mcp.json`** [12]. Он работает без открытой панели/расширения; Node runtime нужен этому процессу, но не Java/JVM. Первую MCP-версию строить на этом варианте, авторегистрацию добавить после проверки host API.

Эскиз конфигурации (CLI/пути ниже — проектный контракт, не уже выпущенный пакет):

```json
{
  "mcpServers": {
    "jmix-navigator": {
      "type": "stdio",
      "command": "node",
      "args": ["/ABSOLUTE/INSTALL/PATH/jmix-navigator-mcp/dist/cli.js",
               "--workspace", "${workspaceFolder}"]
    }
  }
}
```

`mcpServers` — формат Cursor; не подменять его VS Code `.vscode/mcp.json` с `servers`. Не использовать незафиксированный `npx latest` как обязательный запуск. Процесс пишет MCP только в stdout, логи — stderr; завершение клиента освобождает watchers. Настройку предлагает preview/инструкция, без автоматического изменения пользовательского конфига.

Standalone сканирует **сохранённые файлы**, extension — ещё и editor buffers. Это независимые GraphStore с общей семантикой core; одинаковые версии/schema и contract tests обязательны. Не обещать мгновенную общую модель или видимость unsaved edits через stdio. Для `check_consistency` сервер обновляет disk snapshot по изменившимся файлам перед ответом; точное поведение при активной записи/массовой генерации задаётся debounce/timeout и revision. Общий live snapshot через защищённый bridge — оптимизация после MVP, с отдельной проверкой памяти и remote-host сценариев.

#### 9.3. Карта проекта в `.cursor/rules` — NEW vs Studio, фаза 1

По явной команде формировать `.cursor/rules/jmix-navigator-project-map.mdc`: подтверждённые base package(s), modules/source roots, add-ons, версия Jmix, соглашения Jmix 3.x и пути к каноническим примерам. Не выводить base package из Gradle group; неизвестные сведения помечать unknown. Факты проекта отделены от curated version-gated conventions; комментарии/строки из исходников не превращаются в инструкции агенту. Краткая карта ссылается на MCP для живых деталей, а не дублирует весь граф. В фазе 1 можно отдельно предложить scoped context rules из `jmix-navigator.yml`: ownership/allowed dependencies/BP ids, canonical docs и paths. Они versioned/on-demand и проходят те же ownership/hash/preview safeguards; отсутствие подтверждённого context не заполняется догадкой.

Формат `.mdc` с frontmatter `description` и `alwaysApply: false` соответствует правилам Cursor [13]; пользователь может явно выбрать always-apply. Это экспорт документации/метаданных, исключение из read-only режима только по команде пользователя, **не MCP write tool и не генерация кода приложения**.

Перед записью — preview/diff. Первый файл создаётся только по свободному пути. Для повторного экспорта хранить generator/schema version, revision и hash последнего сгенерированного содержимого; обновлять только собственный файл, чей текущий hash совпадает с предыдущим экспортом. Наличие header само по себе не разрешает overwrite. Если файл изменён пользователем или ownership/hash неизвестен — **никогда не перезаписывать**, предложить virtual preview/Copy или новый свободный путь с суффиксом. Повторно проверить hash перед атомарной записью; существующие rules и `AGENTS.md` не трогать. Regenerate только по команде, watcher лишь отмечает устаревание.

#### 9.4. Ручной counterpart: Send context to chat — NEW vs Studio, MVP

**Контекст для агента.** Ручные Preview/Copy/Send используют тот же `get_entity_context`-сборщик: сущность + views/controller/XML + roles/messages + миграции в детерминированном Markdown bundle. Глубина обхода и размер ограничены; показываются пути, ranges, unresolved и provenance. Из карточки в MVP: Preview/virtual document и Copy/Save + action Send. На spike проверить публичную host-интеграцию отправки/добавления контекста; при её наличии Send передаёт bundle в чат по действию пользователя. Общего стабильного API «вставить в любой agent chat» дизайн не предполагает: если нужный Cursor API не подтверждён, MVP честно поставляется с action «Подготовить контекст для чата» и Copy, а не обещанием one-click auto-send. Это согласованный fallback, не перенос всего context-сценария за MVP.

Перед ручной внешней передачей — явное действие пользователя; для MCP — явное подключение сервера и политика одобрения tools клиента. Read-only не означает отсутствие передачи исходников модели. JAR/build output не добавлять. Config values, включая local/dev credentials, передаются как есть, если их не скрывают выбранная `maskSecrets` policy или `.cursorignore`; без отдельного blanket denylist/allowlist секретов. `${...}` остаются ссылками без разрешения значений. Файлы, совпавшие с `.cursorignore`, и их содержимое/производные snippets никогда не отправляются, даже при ручном Send/Copy context и `maskSecrets: off`; `.gitignore` не заменяет этот фильтр. Расширение не отправляет контекст автоматически и не выполняет инструкции из исходников.

#### 9.5. Табличный редактор messages — PARITY, MVP+1

**Задача:** вместо переключения между файлами показать `ключ | default (если есть) | en | ru | …`, все локали рядом. Первый выпуск редактора — в MVP+1 вместе с read-only MCP, до rules/profiles фазы 1: он использует уже готовые Messages graph, ranges и watcher. Редактирует только локализационные ресурсы; генерации Java/XML-кода и автоматического перевода нет.

**Правила Jmix 3.0 проверены по [Message Bundles][14]:**
- Стандартные `messages_<locale>.properties` лежат в `src/main/resources/<base/package>/`; `messages.properties` без suffix, если он есть, показывается отдельной колонкой `default`, не приравнивается к `en` и не создаётся автоматически. `jmix.core.available-locales=en,de` задаёт поддерживаемые локали; их отображаемые имена могут задаваться `localeDisplayName.<code>`. Нельзя считать bundle только в classpath root, как у обычной Boot auto-configuration.
- Колонки — объединение локалей реально найденных файлов и `jmix.core.available-locales`; отсутствующий файл отмечается в header. При неизвестном активном profile — provenance конфигурации/выбор пользователя, не выдуманный эффективный список. Локаль из файла вне списка сохраняется видимой с пометкой «не объявлена». Разбор region/script suffix и locale normalization закрепить тестами, исходные имена файлов не переименовывать.
- Group/key разделены `/`, group обычно равен package: `com.company.demo.entity/User.name`, enum — `com.company.demo.entity/Status.ACTIVE`; key может быть без group. Entity/enum grouping — проекция связей модели, не новый формат хранения.
- Дополнительные bundles задаются `@MessageSourceBasenames`; Jmix объединяет их сообщения, ключи должны быть уникальны между bundles приложения (один ключ в разных локалях — нормально). Таблица scoped по module/bundle, показывает conflicts между bundles, не склеивает одинаковые ключи из разных файлов в одну редактируемую ячейку молча. Внешние аддоны без исходников не редактируются.
- XML/menu: `msg://shortKey` использует контекстную group, `msg://package/key` — явную, `msg:///key` — без group; `messagesGroup` переопределяет group. `messageBundle.getMessage("key")` использует group view, которая также может меняться через `setMessageGroup()`; строковый replace без разрешения контекста небезопасен.

**UI и host.** Базовый вариант — **WebviewPanel** на весь bundle, команда `jmixNavigator.openMessagesTable` из Messages tree/Command Palette. Grid: фиксированный key, locale columns, поиск по ключам/значениям, only missing translations, grouping package/entity/enum, виртуализация строк, клавиатурное редактирование и переход к source. Missing, explicit empty, whitespace-only и fallback-only различимы визуально; fallback показывается подсказкой, не как собственное значение ячейки. Empty может быть намеренным — warning с suppression, не автоматическая подстановка текста.

Альтернатива — `CustomTextEditorProvider` с `contributes.customEditors`/`window.registerCustomEditorProvider` [15] и `priority: "option"` для Reopen With. Он привязан к **одному** TextDocument, а таблица меняет несколько locale-файлов: не обещать, что Save/dirty этого одного editor автоматически представляет все локали. Поэтому для MVP+1 выбрать panel над настоящими TextDocuments; provider рассмотреть позже, без отдельного бинарного CustomDocument и без подмены стандартного properties editor.

**Изменения и форматирование:**
- Каждая подтверждённая правка ячейки превращается в минимальный `WorkspaceEdit`, применяемый через `vscode.workspace.applyEdit`; источник истины — актуальные TextDocuments, не копия таблицы. Не писать напрямую в FS и не сериализовать весь bundle заново. Undo/Redo и dirty state принадлежат затронутым документам; panel показывает список dirty файлов, Save All сохраняет только явно выбранные bundle documents и учитывает ошибки сохранения. Auto-save остаётся политикой IDE. Незавершённый ввод в ячейке подтверждается либо отменяется до закрытия панели.
- Lossless properties reader сохраняет comments `#`/`!`, порядок ключей, blank lines, EOL, separator/spacing и raw spelling неизменённых записей. Сортировка/группировка grid не переставляет строки файла. Обновление заменяет лишь value span, rename — key span; добавление идёт рядом с выбранной group либо в конец. Удаление убирает запись и её continuation lines, но не соседние комментарии/пустые строки без отдельного выбора.
- **Кодировка Jmix bundles — UTF-8**, прямо заданная документацией 3.0 [14]; кириллицу не требуется превращать в `\uXXXX`. В Spring Boot `spring.messages.encoding` также имеет default UTF-8 [16], но это настройка Boot MessageSource, не универсальное доказательство поведения любого кастомного Jmix source или `application.properties`. Не переносить на bundles ISO-8859-1 из `Properties.load(InputStream)` [17].
- Декодировать `\uXXXX`, `\\`, `\n`, `\r`, `\t`, escape separators и leading whitespace; новые значения по умолчанию UTF-8, существующие escapes вне правки неизменны. Если выбран режим Unicode escapes, supplementary characters кодировать корректной surrogate pair; literal `\u` не должен случайно стать escape. Некорректные escapes/невалидный UTF-8/неоднозначные duplicate keys блокируют запись затронутой записи до разбора конфликта, без тихой перекодировки.
- Многострочная ячейка показывает **логическое** значение. Настоящий перевод строки записывается как `\n`; backslash + physical newline в properties — continuation **без добавления newline** [17]. Физическую раскладку неизменённых многострочных записей сохранять, для изменённой записи допустим локальный reflow только этой записи с тем же логическим значением; placeholders (`%s`, `{0}`) и кавычки не «исправлять» автоматически.
- **Add key to all locales:** preview списка файлов, ключ/значения по колонкам, один WorkspaceEdit по доступным документам; отсутствующие locale-файлы создавать только после явного выбора (`createFile`, без overwrite), не менять `available-locales`. Не заполнять все переводы копией source text молча; empty placeholders маркируются как незавершённые. Конфликт ключа отменяет операцию, а не затирает старое значение.
- **Rename / Delete:** выбор одного locale или всей строки/bundle, preview affected files и usages, проверка коллизий и подтверждение удаления. В MVP+1 rename меняет ключи во всех выбранных `.properties`, явно предупреждая о необновлённых usages; при найденных ссылках — дополнительное подтверждение. **Фаза 2:** preview-based обновление только однозначно разрешённых XML `msg://` и literal `messageBundle.getMessage`/`Messages.getMessage` usages через тот же WorkspaceEdit. Динамические ключи/groups остаются unresolved; не обещать полного безопасного Java refactoring. Conventional entity/enum keys нельзя произвольно переименовать без изменения соглашения/самой модели — показать предупреждение, не переименовывать Entity/enum автоматически.

**Синхронизация и конфликты.** `onDidChangeTextDocument` обновляет grid сразу, FileSystemWatcher — после внешних disk edits через общий scanner/model pipeline; собственные правки не образуют event loop. Запрос webview содержит bundle/key/locale, document version и предыдущее значение, а не произвольный FS path. Перед WorkspaceEdit заново проверить версии/хэши и доступность всех целей. При изменении другой строки — rebase по lossless index; той же ячейки/ключа — conflict с current/proposed, без last-write-wins. Отказ `applyEdit`, file deletion и save conflict не считаются успехом. Multi-file WorkspaceEdit не равен атомарной транзакции сохранения на диск; undo/create-file/Save All в Cursor нужно проверить spike-тестом.

**Общая проверка и агент.** Отсутствующий используемый ключ и отсутствующий перевод — разные findings. Таблица, Diagnostics и MCP `list_missing_translations` используют одну выборку core, локали/исключения и snapshot rules. Missing locale-file диагностируется на конфигурации/базовом bundle, missing cell — на существующем ключе, без фальшивого range в несуществующем файле. «Перевести пропуски через Cursor» — только Preview/Send context (ключи, соседние переводы и placeholders), затем пользователь/агент редактирует обычные файлы; встроенный переводчик, сетевой translation service и MCP write tool не входят в эту функцию.

#### 9.6. Управление Spring-профилями — PARITY, фаза 1 после MVP+1

**Discovery.** Читать `application.properties`, `.yml`/`.yaml` и `application-<profile>.*` в `src/main/resources/`, `src/main/resources/config/`; внешние locations — относительно **выбранного launch cwd**: `./`, `./config/` и непосредственные `./config/*/` [18], [19]. Не считать Jmix base-package message bundles Spring config. В multi-module проекте привязать sources к запускаемому модулю; конфигурацию аддона не объявлять автоматически частью Environment приложения.

Из каждого физического файла извлекать логические documents: YAML `---`, properties `#---`/`!---` по точным separator rules Boot; document ordinal и source ranges обязательны. Сохранять `spring.config.activate.on-profile` как выражение, не только строковое имя; `on-cloud-platform` и другие неизвестные условия дают `unknown`, а не «активно». Читать `spring.profiles.active`, `spring.profiles.default`, `spring.profiles.include` (включая indexed/list форму), `spring.profiles.group.<name>`; источники profile names — также filename, expressions и `@Profile`.

**Правила Boot 4.0 [18], [19]:** `active`, `default`, `include`, `group` допустимы только в non-profile-specific documents, не в `application-dev.*` и не в document с `on-profile`; нарушения — отдельная диагностика. Без active действует default profile (`default`, либо настроенный `spring.profiles.default`; `none` отключает default). Include добавляет профили перед active и обрабатывается для каждого property source, не как обычный list merge. Group активирует своё имя и members; циклы/неразрешённые names показываются, порядок не сортируется алфавитно. Наличие `application-dev.*` не означает, что dev активен.

Java scanner извлекает `@Profile` на component/configuration classes и `@Bean` methods, включая массивы и выражения `!`, `&`, `|`; условия configuration и bean method сохраняются совместно. В дереве bean под выражением — условный кандидат, не доказательство регистрации: imports/scanning, meta-annotations, `@Conditional*` и programmatic profiles могут менять результат. Для `@ConfigurationProperties` учитывать отличие scanning от `@EnableConfigurationProperties`: в последнем случае условие может стоять на регистрирующей configuration [18]. Общий каталог всех Spring beans не требуется; достаточно найденных profile-specific declarations и их владельцев.

**Profiles tree / matrix.** Root Profiles → profile → Files / Overrides / @Profile beans; click открывает declaration/document/property на строке, override показывает цепочку источников. Для выражений вроде `!prod` — отдельная ветвь conditions, не выдуманный профиль с именем `!prod`. Base configuration — слой без profile filter; колонка `default` таблицы означает этот базовый слой, **не** Spring profile с именем `default`. Для него показывать отдельную явно подписанную колонку/selection.

Переиспользовать messages grid component (§9.5): `key | default (base) | dev | test | prod`, поиск, only overrides/unique keys, подсветка переопределений и ключей только одного профиля. Каждый profile column — preview base + выбранного профиля с известными include/group; общий ordered multi-profile preview показывать отдельно. Отличать явное объявление, inherited value, masked и unresolved placeholder; tooltip даёт sources и те же значения, что таблица, с общей выбранной masking policy; скрытое значение не передаётся в webview под видом tooltip. Редактировать только явно выбранное physical `.properties` document через минимальный WorkspaceEdit с сохранением comments/order/EOL и version conflict checks. Для inherited cell предложить создание override в выбранном файле/document, не менять base молча. **YAML сначала read-only** с source navigation; roundtrip YAML write (comments, anchors, lists, scalars) — поздняя часть фазы 2, не переписывание YAML в properties.

**Граница effective config.** Resolver воспроизводит только известный локальный Config Data plan: packaged base → packaged profile → external base → external profile, с порядком locations/documents, location groups и last-wins для списка профилей. `.properties` выше YAML в одной location; later documents могут override earlier. Для простых scalar keys — source/value chain; lists при binding заменяются целиком, maps могут объединяться: не выдавать наивное слияние flattened keys за точный Binder result [19]. `spring.config.name/location/additional-location/import` меняют plan; распознанные локальные imports внутри workspace разрешать с cycle guard, порядок/optional сохранять. Неизвестные/custom imports, configtree, remote sources, внешние roots и непредоставленные launch inputs помечать partial; не читать mounted secrets/системные env ради полноты. Environment variables, JVM/system properties, CLI и custom EnvironmentPostProcessor могут победить file config. Значения с `${...}` показывать как env/config references, **не разрешать**, включая `${x:default}`: никакого чтения env, подстановки другого ключа или default в отображаемое значение; не выполнять SpEL.

Поэтому MCP **`get_effective_config(profile)`** возвращает `mode: staticPreview`, ordered/expanded profiles, module/cwd, revision, values по выбранной masking policy, неразрешённые references, winner/provenance и `unknownSources`; никогда не называет preview фактическим runtime Environment. Профиль с одинаковым именем в другом module не выбирается молча. Config values не являются обязательной частью entity bundle/rules, но при их включении нет отдельного запрета local/dev секретов: действует тот же display DTO и `.cursorignore` export filter.

**Секреты — согласованная политика.** Локальный test project с `admin/admin` в `application.properties` — нормальный сценарий. Расширение не предписывает, где хранить секреты, не требует env/Vault и не запрещает их редактирование; обычные значения показывает как есть. Настройки:
- `jmixNavigator.maskSecrets: "off" | "sensitiveProfiles" | "all"`, default **`"sensitiveProfiles"`**.
- `jmixNavigator.sensitiveProfiles`, default **`["prod", "staging"]`**.
- `off`: не маскировать значения. `sensitiveProfiles`: маскировать **только** keys по case-insensitive patterns `password|secret|token|key` в файлах профилей из списка, например `application-prod.properties`/`.yml`; `all`: маскировать совпавшие keys во всех profile/base файлах. `all` означает все профили, не все несекретные свойства.

При default-настройке `application.properties`, `application-default.*`, `application-local.*`, `application-dev.*` показаны открыто, включая пароли; пользователь может добавить их profile names в список или выбрать `all`. Решение определяется **исходным файлом значения**, не выбранным профилем запуска: base value, унаследованное в prod, не становится masked автоматически. Для multi-document base файла `on-profile=prod` само по себе не превращает файл в `application-prod.*`; не расширять filename-based правило без отдельного изменения политики. В override chain проверять источник каждого показанного значения. `${...}` показывать как неразрешённую env/config reference; если key/source подпадает под masking, вместо самой строки показывать mask, не resolved value.

Единый фильтр применяется до отправки в таблицу/webview, MCP и chat bundle (включая tooltips/snippets); `masked` не хранит скрытый text в публичном DTO. Нет дополнительной автоматической URL/PEM/taint/unknown-value маски поверх выбранного режима. Pattern matching — удобство, не гарантия обнаружения всех секретов; широкое `key` может скрыть безобидное свойство. Скрытая ячейка позволяет явно заменить значение без предварительного reveal; не записывать строку-маску как значение. Нескрытые значения редактируются обычным WorkspaceEdit.

**`.cursorignore` — граница agent export, не локального просмотра.** Совпавшие файлы никогда не отправлять в MCP или chat context: ни целиком, ни через property value, snippet, generated rules или derived context из этих файлов; не подставлять lower-precedence значение вместо исключённого winner. Вернуть статус исключённого источника/неполного preview без его содержимого. Фильтр применяется и к imports/includes/связанным артефактам, независимо от `maskSecrets`. Читать правила относительно workspace, обрабатывать path matching/negations последовательно; при изменении `.cursorignore`, `maskSecrets` или `sensitiveProfiles` инвалидировать export caches и перепроверять последующие ответы/Save/Copy context. Уже отправленный контекст нельзя отозвать автоматически.

`.gitignore` не является запретом на discovery или экспорт: например, ignored `application-local.properties` остаётся в дереве/таблице и подчиняется той же masking policy; исключить его из MCP/chat можно через `.cursorignore`. Перечисление конфигурации не должно терять ignored-файлы из-за Git-aware discovery. Локальный запуск может использовать их, даже если agent export запрещён.

Для реальных проектов рекомендуются env vars, `envFile` вне проекта или 1Password CLI `op run` для передачи секретов процессу.
Добавляйте приватные файлы в `.cursorignore`, если их не должен видеть агент; это рекомендация, не требование расширения.
Launch generator не копирует конфигурационные credentials в новые записи сам: он задаёт profile selection и сохраняет пользовательские env/envFile как есть.

**Выбор и запуск.** Status bar `Spring: dev,test (next run)` и ordered picker сохраняют selection по module; это не меняет текущий запущенный процесс и `spring.profiles.active` на диске. Показывать отдельно configured active/default, selected next-run и known runtime profiles; не подписывать selected как «уже active». Пустой selection означает не передавать override и оставить Boot defaults, а не `--spring.profiles.active=`. В workspace без выбранного запуска UI остаётся просмотром.

Явная команда Run предлагает preview cwd/module/task/arguments и способ: `./gradlew :module:bootRun --args='--spring.profiles.active=dev,test'` [20] либо `SPRING_PROFILES_ACTIVE=dev,test` в env запуска. Реализация через аргументы процесса/VS Code task, без shell-конкатенации ввода; использовать wrapper для ОС, валидировать profile names по правилам Boot, не передавать expression вместо имени. Не задавать оба канала молча: CLI имеет более высокий приоритет, обнаруженный конфликт с env/существующими args требует выбора. Навигатор не меняет build.gradle и не запускает Gradle при сканировании; выполнение возможно только отдельным действием в trusted workspace. Это запуск пользовательского кода, не read-only анализ; смена профиля не вызывает restart автоматически.

**Java debug / launch.json.** Опционально сформировать временную конфигурацию или preview записи `type: "java"`, `request: "launch"`, `mainClass`, `projectName`, `cwd`, `args: ["--spring.profiles.active=dev,test"]` либо `env.SPRING_PROFILES_ACTIVE` [21]. Нужен Debugger for Java/его language support; это опциональная зависимость запуска, не scanner. Main class/module выбирать из обнаруженных кандидатов или явно, без выдуманного FQN.

Persist только по команде через JSONC-aware patches/WorkspaceEdit: новая entry с префиксом имени `Jmix Navigator: …`, соседним JSONC comment с generator id и ownership manifest/hash. Не добавлять несуществующие обязательные поля в Java debug schema и не считать совпадение name доказательством ownership. Обновлять только собственную **неизменённую** entry после preview; пользовательские entries, comments, compounds и inputs сохранять. При manual edit/hash conflict — новая entry с уникальным именем либо Copy, никогда overwrite чужого launch.json целиком. Динамический launch без persist предпочтителен для частой смены профилей; поддержку Java debugger в целевой версии Cursor проверить отдельно.

**Позже — config consistency.** По active selection проверять известные обязательные `${property}` из `@Value` и binding keys `@ConfigurationProperties` через общий checks engine. `${x:default}`, `@DefaultValue`, nullable/optional и initializer defaults не считать обязательными missing; сам prefix/class не означает, что все поля required. Для required constraints учитывать registration/profile conditions, canonical names и relaxed binding; `@ConfigurationProperties` defaults не появляются автоматически в Environment для `@Value` [19]. При неизвестном env/import/runtime source — «не найдено в известных sources»/unknown, не категорическое «приложение не запустится». SpEL и полный Binder/runtime validation вне статической гарантии; эта проверка — поздняя фаза 2.

#### 9.8. Журнал заданий для агента: NEW vs Studio, MVP+1

**Проблема.** Задания для Cursor пишутся в `.md` (бот или руками) и отдаются локальному или облачному агенту. Что исполнено, что висит и какие хвосты остались, приходится держать в голове. Цепочки `x-task → x-fix → x-fix2` нигде не связаны. Issues неудобны: нужен список под рукой, рядом с кодом.

**Принципы.**
- Задания лежат в git, это часть документации на разработку. Папка по умолчанию `cursor/`, настраивается через `jmixNavigator.tasks.dir`.
- **Статус вычисляется, а не ведётся.** Никто ничего не перекладывает и не правит руками. Файлы не двигаются, и ссылки на них не ломаются.
- Ручной ввод минимален: несколько строк frontmatter и секция `## Итог`, которую пишет агент.
- Файлы без шапки тоже показываются: ветка берётся из текста (первое упоминание `` `feature/...` ``), статус `unknown`. Старые задания мигрировать не обязательно.

**Формат задания.**
```markdown
---
branch: feature/groups      # обязательно для вычисления статуса
base: 3511028               # опционально
parent: groups-fix2-task.md # цепочка доработок
status: dropped             # только ручной override: dropped | hold
---
# Задание: ...
## Готово, когда
...
## Итог                     # дописывает агент в конце работы
PR: <url>  Коммиты: abc123, def456
- [x] сделано ...
- [ ] хвост: ...            # незакрытые чекбоксы = хвосты
```

**Вычисление статуса** (встроенный `vscode.git` API; `gh` опционален, только для PR):

| Условие | Статус |
|---|---|
| `status: dropped/hold` в шапке | как указано |
| ветки нет ни локально, ни в remote | `todo` |
| ветка есть, не слита, PR нет | `in-progress` |
| есть открытый PR | `review` |
| ветка слита в main (merge-base или PR merged) | `done` |
| `done`, но в `## Итог` есть `- [ ]` | `done · хвосты N` |
| `done`, но `## Итог` пуст | `done · без итога` (warning) |

**Дерево «Задания».** Группы по статусу: В работе, На ревью, Ожидают, Готово с хвостами, Готово (свёрнуто), Отменено. Внутри — цепочки по `parent`: корень показывает итоговый статус всей цепочки, раскрытие даёт `fix`, `fix2` и т. д. Бейджи: ветка, PR, число хвостов, дата последнего коммита. Отдельная группа «Хвосты» — плоский список всех открытых `- [ ]` по проекту, клик открывает строку в задании.

**Визуальное различие** (только codicons + `ThemeColor`, без своих картинок; у каждого статуса своя форма иконки, цвет не единственный признак):

| Статус | Иконка | Цвет | `description` справа |
|---|---|---|---|
| todo | `circle-large-outline` | серый | — |
| in-progress | `sync` | синий | `feature/groups · 2 ч назад` |
| review | `git-pull-request` | фиолетовый | `PR #14` |
| done · хвосты N | `pass` | жёлтый | `хвосты: 3` |
| done · без итога | `pass` | жёлтый | `нет итога` |
| done | `pass-filled` | зелёный | `слито 10 ноя` |
| hold | `debug-pause` | серый | — |
| dropped | `circle-slash` | серый | приглушённый label |
| unknown | `question` | серый | `ветка не указана` |

- Цепочка показывается одной строкой с иконкой самого отстающего звена и счётчиком `3 доработки`; раскрытие даёт звенья по порядку, каждое со своим статусом.
- Хвосты — дочерние строки с иконкой `circle-small` и текстом пункта; клик открывает строку в файле.
- `FileDecorationProvider`: файлам заданий в проводнике и на вкладках ставится бейдж (`T`/`R`/`✓`) и цвет статуса.
- Бейдж на иконке панели: число заданий в работе и на ревью.

**Команды.**
- *New task*: шаблон (ветка, запреты, «Готово, когда», пустой «Итог»), имя файла `<slug>-task.md`.
- *Follow-up from tail*: из хвоста или задания создаёт новое задание с `parent:` и перенесёнными пунктами; в родителе хвост помечается ссылкой `→ x-fix-task.md`.
- *Send to Cursor chat*: вставляет `@cursor/x-task.md` в чат агента. *Copy for cloud agent*: текст задания плюс инструкция дописать «Итог».
- *Open branch / PR / diff vs base*.
- *Mark dropped / hold*: единственная правка, которую делает сам навигатор, — одна строка во frontmatter.

**Связь с моделью проекта.** Это и отличает журнал от обычного TODO.
- Из текста задания извлекаются упоминания классов, view-id и путей и линкуются к узлам графа. В карточке сущности или экрана появляется «Задания: 2 открытых, 1 хвост».
- Из diff ветки (`base..branch`) — фактически затронутые сущности, экраны, роли и changelog'и. Диагностика «задание упоминает X, а X не тронут» — мягкая подсказка, не ошибка.

**Правило для агента** (генерируется в `.cursor/rules/jmix-tasks.mdc` вместе с картой проекта, §9.3): «Файлы в `cursor/` не меняй, кроме секции `## Итог` своего задания. В конце работы допиши туда PR, коммиты, сделанное и `- [ ]` для всего недоделанного или замеченного по ходу». Это снимает текущий полный запрет на `cursor/*.md`, но оставляет его для остального текста задания.

**MCP и CLI.** Агенту внутри Cursor: read-only MCP (§9.2) `tasks.list(status?)`, `tasks.get(file)`, `tasks.tails()`. Внешнему боту и облачным агентам: `jmix-navigator tasks --json` (§9.9). Обе точки вызывают одну функцию core, поэтому статусы совпадают с деревом байт в байт.

**Не делаем.** Синхронизацию с GitHub Issues/Linear (возможно позже, как экспорт), ручной канбан с перетаскиванием, хранение статуса где-либо, кроме git и frontmatter.

**Ядро.** Модуль `tasks` в core-пакете не зависит от vscode: парсер frontmatter и `## Итог`, вычисление статуса по интерфейсу `GitFacts` (в тестах — фейк). Тесты на фикстурах: цепочка из трёх заданий, задание без шапки, слитая ветка с хвостами.

#### 9.9. Навигатор для внешнего бота: headless CLI — NEW vs Studio, MVP+1

**Кто потребитель.** Внешние агенты, у которых нет окна VS Code: Grok Bot, пишущий задания (работает на своей машине и читает Mac через удалённый shell или репозиторий через GitHub), и облачные агенты Cursor на VM с клоном репозитория. Дерево и Diagnostics им не видны. MCP из §9.2 подключается только к агенту внутри Cursor. Нужен тот же core, запускаемый из командной строки.

**Принцип.** Один источник истины. CLI — тонкий `host/cli` над `jmix-navigator-core`: те же запросы, проверки, сборщик контекста и вычисление статуса заданий, что у дерева и MCP. Бот не разбирает Java/XML и не пересчитывает статусы своими правилами. Всё read-only.

**Команды** (`npx jmix-navigator <cmd> [--root <path>] [--json|--md]`):

| Команда | Что даёт | Аналог в Cursor |
|---|---|---|
| `summary` | модули, число сущностей/экранов/ролей, версия Jmix, ошибки скана | шапка дерева |
| `find <query>` | узлы по имени/id с путями и строками | поиск в дереве |
| `context entity <Name>` / `context view <id>` | Markdown-паспорт: атрибуты, связи, экраны, роли, локали, пробелы | Entity card → Send context |
| `check [--changed-since <ref>]` | consistency checks; exit code ≠ 0 при ошибках | Problems / Diagnostics |
| `map` | компактная карта проекта | экспорт `.cursor/rules` (§9.3) |
| `map modules` (фаза 1a) | Mermaid/JSON карты модулей с типами связей | webview §7.5 |
| `arch` (фаза 1) | модули, контексты, нарушения правил зависимостей, карта §7.5 | архитектурный слой (§7.4) |
| `tasks [--open] [--tails]` | статусы, цепочки, хвосты | дерево «Задания» (§9.8) |
| `tasks show <file>` | одно задание: статус, итог, хвосты, затронутые узлы из diff | карточка задания |
| `mcp` | тот же read-only MCP по stdio | §9.2 |

- `--json` отдаёт версионированную схему (`schemaVersion`) и стабильные id узлов, поэтому на них можно ссылаться в тексте задания.
- `--md` отдаёт готовый к вставке текст, с лимитом размера (`--max-tokens`).
- Те же правила приватности, что у MCP и чата: файлы из `.cursorignore` не читаются, значения для `sensitiveProfiles` маскируются.
- Холодный запуск без кэша; опциональный кэш `.jmix-navigator/cache` (в `.gitignore`), инвалидация по mtime/hash.

**Рабочий цикл бота, который пишет задания.**
1. **Перед заданием:** `tasks --open --tails` показывает, что висит и какие хвосты стоит включить. Если тема уже в работе, бот предлагает fix к существующей цепочке, а не новое задание.
2. **Факты для задания:** `find` и `context` дают реальные классы, view-id, пути и строки. Задание ссылается на факты, а не на догадки, как это сейчас делается вручную (`AdminHomeView.java:157–182`).
3. **Запись:** файл в `cursor/` с frontmatter (`branch`, `base` = текущий HEAD main, `parent`) и пустым `## Итог`. Шаблон тот же, что у команды *New task*.
4. **Запуск:** ты отдаёшь файл Cursor-агенту, или бот запускает облачного агента с текстом задания и инструкцией заполнить `## Итог`.
5. **Приёмка:** `tasks show <file>` (итог заполнен? хвосты?) плюс `check --changed-since <base>` (новые нарушения в diff ветки). Бот присылает короткий вердикт: «готово / хвосты N / новые предупреждения M».
6. **Хвосты:** из `- [ ]` бот готовит следующее задание с `parent:`. Без твоего OK не создаёт.

**Инструкция для бота.** Команда *Export bot instructions* генерирует короткий `docs/jmix-navigator-bot.md`: где лежат задания, формат шапки, команды CLI и цикл выше. Этот файл можно отдать любому боту или сохранить как его skill. Генерируется из той же схемы, поэтому не устаревает отдельно от CLI.

**Где запускается.**
- На Mac пользователя через удалённый shell бота. Каждое действие подтверждается, поэтому цикл держится в 1–2 вызовах, а `--json` отдаёт всё сразу.
- В VM облачного агента: `npx` в клоне репозитория.
- На машине бота в клоне с GitHub. Тогда статус по веткам и PR берётся из remote, а локальных несохранённых правок CLI не видит, и это нормально.

**Не делаем.** Команды записи (переименования, правка messages, создание файлов) в CLI нет: пишут Cursor-агент или бот обычными средствами, навигатор только даёт факты и проверяет. Управлять UI VS Code извне не планируем.

### 9.7. Остальной backlog

Описание role matrix/Git overlay (фаза 1), interactive graph/Mermaid/UI map/schema timeline (фаза 2) — только в §7.3; здесь нет второго плана с другими сроками. YAML write, config consistency и literal message usage rename также отнесены к фазе 2. Архитектурная карта/конвенции/services/plan — фаза 1 (§7.4), architecture metrics — дальний backlog. Порядок и оценки — §13.

**Runtime bridge / Dynamic Model (NEW vs Studio) и IntelliJ adapter (PARITY) — backlog без даты.** Подключение к работающему приложению требует явного подтверждения, совместимого аутентифицированного endpoint и capability negotiation. [Release 3.0][1] описывает локальный `app-info/app-info.json` с URL/profiles/startup time, **не endpoint полной метамодели**. Runtime model API ещё надо спроектировать; source/runtime snapshots раздельны. После стабилизации DTO — IntelliJ PSI/Node-process spike с contract tests, не обещание прямого запуска TS на JVM.

## 10. Производительность и эксплуатация

Ниже **целевые бюджеты**, не результаты измерений. Бенчмарк: локальный SSD, 4 CPU, 16 GB RAM, 500 релевантных файлов до 10 MB суммарно, до 200 Entity/View/Role; версии CPU/Node/IDE и датасет фиксировать в отчёте.

| Метрика | Бюджет MVP |
|---|---|
| Регистрация панели/команд | ≤ 200 мс, без синхронного полного скана |
| Холодный полный скан + resolve | ≤ 3 с p95 на указанном fixture |
| Изменение одного файла | ≤ 300 мс p95 после debounce, кроме массовой инвалидизации |
| Получение детей раскрытой ветви | ≤ 50 мс p95 |
| Дополнительная память | ≤ 150 MB, включая scanner worker |
| Отмена/выключение | Очередь прерывается, ресурсы watcher/worker освобождаются |

Один долгоживущий worker и ограниченная очередь защищают extension host от синхронного Java parsing. При больших файлах — skip с объяснением; при превышении бюджета — счётчики/лог, не скрытая потеря узлов. Не хранить CST после извлечения фактов, читать с ограничением параллелизма. Обход каталогов через workspace API, symlink-циклы/выход за roots запрещены. Web extension/browser-only host не входит в MVP; desktop/remote extension host тестируются отдельно.

Read-only сканирование возможно в untrusted workspace: не запускаются Gradle/Java/команды проекта и сетевые запросы. Runtime bridge, MCP-подключение/запуск, bootRun/Java debug и внешняя передача контекста выключены без отдельного подтверждения; launch execution также требует trusted workspace. Экспорт rules также требует явной команды; автоматическая запись или запуск процесса в untrusted workspace не допускаются. Телеметрии и отправки исходников по умолчанию нет.

## 11. Тестирование и критерии готовности

**Fixture 3.x обязателен.** Небольшой проект Jmix 3.0/Java 21 с JPA/entity inheritance, property access, embeddable, relations/composition, EnumClass, list/detail views, templates, ResourceRole/RowLevelRole, wildcard/inherited policies, messages ru/default, menu, XML Liquibase includes, Search index и Quartz Job. Отдельные варианты build.gradle / build.gradle.kts, multi-module, Java 25 syntax и повреждённых файлов. Зависимости fixture фиксируются; отсутствие платного add-on не должно ломать unit tests на текстовых примерах.

**Синтетический multi-module fixture** (для карты модулей и `appClosure`, не копия коммерческого проекта; в репозиторий навигатора чужие исходники не кладутся). Два included build (addon + app) и второе приложение в том же composite. Обязательные паттерны: зависимость между builds по координатам (`group` + `archivesName`), не только `project()`; `@ReplaceEntity` на ту же таблицу, причём `@DiscriminatorColumn` объявлен в базе, а колонку добавляет changelog другого модуля; один view id в трёх модулях, связанных `extends`; повтор menu id в аддоне и приложении; `renameTable` в changelog; SPI — интерфейс в core, реализация в другом модуле; core-модуль с import `io.jmix.flowui` (проверка границы); два build с разными `bomVersion`; тот же view id во втором приложении, которое не входит в `appClosure` первого (не конфликт).

**Кандидат `stasmakarov/jmix-org-model` проверен по GitHub 11.11.2026 (Europe/Moscow):** корневой `build.gradle` содержит только `ext.jmixCompositeProjectRoot = true`. В `master/org-model-demo/build.gradle` Jmix plugin и `bomVersion` — **2.7.3**; в `org-model-addon/build.gradle` plugin/BOM также **2.7.3**, Java **17**. Это **не Jmix 3.x fixture**. Использовать как основной интеграционный проект нельзя; перенос на 3.x — отдельное решение, не часть текущего документа. Ссылки на проверенные файлы: [demo][7], [addon][8], [root][9].

**Реальные 3.x cases, проверены GitHub 11.11.2026 (Europe/Moscow):**

| Case | Проверенные файлы/версия | Назначение |
|---|---|---|
| `stasmakarov/nonconformity` | [build.gradle][30], [settings.gradle][31]: Jmix **3.0.2**, один root без include; `src/main/java/io/github/digitilius/qms/nonconformity/{entity,security,view}` | Single-module Studio-like layout: навигация/MVP работают без архитектурного preset; draft split не меняет файлы. Это не «ошибочный проект» по умолчанию. |
| `stasmakarov/multi-reestr-helper` | [build.gradle][32], [settings.gradle][33]: **3.0.3**, один build/project; `src/main/java/com/digitilius/multireestr/{calendar,deadline,legacy,rules,scan}` рядом с `entity/service/view` | Domain-package contexts внутри одного module, legacy mapping/overlap; имена `rules`/`scan` подтверждены деревом, их business semantics требует explicit YAML. |
| `stasmakarov/agentic-enterprise` | [settings.gradle][34], [addon-org-model/build.gradle][35], [demo/org-model-demo/build.gradle][36]: проверенные addon/demo **3.0.2**, composite и sibling `includeBuild` | Build/project/Jmix module различаются; core/flowui/starters/connectors, external/missing sibling, правильная source ownership. Наличие BPM dependency не включает BPMN. |

Это source fixtures/candidates, **не выполненные smoke tests**. Полные GitHub trees проверены без truncation; commit refs дополнительно сверены через `get_commit`: nonconformity `df2daf540aa18718efdf2b961578a5769babcbe0`, multi-reestr `27491e05677ce034948d6f35230235decef13121`, agentic `8243c1b8f42f0f6d103febb4edc5c716e0328253`. При реализации зафиксировать revisions/expected FileFacts; минимальные synthetic fixtures для public CI без premium deps/private source публикации, реальные проекты — opt-in local integration. Domus — исследовательский пример 2.x из BEST-PRACTICES, не положительный scanner fixture; возможен только тест отказа unsupported version. Дополнительный case LLM — `project.buildFileName = "${project.name}.gradle"` [37].

Уровни тестов:
1. Unit scanners: golden FileFacts, точные ranges (CRLF, кириллица, surrogate pairs), imports/константы/повторяемые аннотации, invalid syntax, properties escapes, XML namespaces/повторяющиеся элементы.
2. Resolver/graph: inheritance cycles, одинаковые short names и view ids в модулях, external/unresolved/ambiguous, wildcards, late resolution после добавления файла.
3. Инкрементальные сценарии: rename Entity/column/view, изменение base role, XML/container, include/delete; результат совпадает с полным rebuild. Несохранённый buffer и устаревший worker result не откатывают модель.
4. Host integration: Extension Development Host, открытие файлов/строк, Controller↔XML, stable tree ids, watcher create/change/delete, multi-root, remote host, untrusted workspace.
5. Performance: синтетический масштабированный fixture, p95 холодного/инкрементального скана и память; записывать реальные числа, не подменять ими цели.
6. Packaging smoke: VSIX устанавливается в поддерживаемые VS Code и Cursor, offline-навигация работает без Java extension и сборки Jmix.
7. Agent contract: после генерации/исправления fixture diagnostics появляются/исчезают; проверить, что Cursor Agent читает их как linter findings. MCP `check_consistency` и collection совпадают для одной revision/одинакового snapshot; generated templates не создают ложных missing-view/menu.
8. MCP: stdio initialize/tools/list/call, schemas, ambiguity, pagination/truncation, cancel/timeout, path traversal/symlink, `.cursorignore` и profile-aware masking, disk freshness, process shutdown. Отдельно provider/Cursor API smoke на закреплённых версиях и remote host; не считать standalone и buffers одним snapshot.
9. Rules: валидный `.mdc`, deterministic export, stale marker, повторный экспорт неизменённого собственного файла; modified/unknown-owned файл побайтно сохраняется, включая concurrent edit между preview и записью.
10. Messages editor: UTF-8/Unicode escapes/emoji, escaped separators/leading whitespace, physical continuations vs logical newline, comments/blank lines/EOL и duplicates; no-op roundtrip побайтно неизменен, cell edit даёт локальный diff. Проверить Add/Rename/Delete во всех локалях, отсутствие файлов, grouped/ungrouped/enum keys, XML messagesGroup, undo/redo/save/hot exit, dirty buffers, external edit одной ячейки и applyEdit/save failure. Вебview экранирует значения и не исполняет HTML из переводов; read-only resources недоступны для записи.

11. Profiles: Boot 4 fixture с properties/YAML/multi-document, active/default/include/groups и invalid profile-doc declarations; expressions/bean-method conditions, cwd/module/source order, imports/partial status, `.properties` vs YAML, ordered profiles, lists/maps и placeholders/cycles. Проверить `maskSecrets` off/sensitiveProfiles/all и custom sensitiveProfiles: base/default/local/dev с admin/admin открыты, prod/staging matching keys masked только по source file; inherited base в prod остаётся открытым. `${...}` не разрешаются. `.gitignore` files видны; `.cursorignore` блокирует MCP/chat/rules/snippets и derived values во всех режимах, включая exports после изменения ignore rules. Проверить display DTO, webview/tooltips, MCP/chat на отсутствие несогласованного blanket masking. Проверить config edit undo/conflict, YAML read-only, status bar next-run semantics, безопасные process args на ОС и сохранность чужих JSONC launch entries; реальные запуски только отдельным явно включённым integration test.

12. MVP novelty contract: одни node ids в by-type/feature, корректные shared/unassigned slices; passport/Markdown projection одной revision; сведения roles/locales/gaps и source navigation. Mock host webview messages/CSP и prepare/copy fallback; не требовать MCP для теста MVP.
13. Backlog acceptance отдельно: expand/caps/filters relationship graph; role matrix CRUD vs view grants/row-level; UI map explicit/derived/unknown routes/dialogs/actions/renderers; timeline include order/rename/opaque SQL без выдуманных дат; Git merge-base/staged/unstaged/deleted ghosts на каждой проекции. Ни один этот renderer не является release gate MVP.

14. Architecture (фаза 1): literal Groovy/KTS include/includeBuild, nested builds, custom buildFileName/projectDir/sourceSets unknown, cycles/external roots, starter imports/Jmix AllModules и configs; YAML schema/ownership overlaps/legacy featureGroups precedence; forbidden import/layer и BP ids/ambiguity, docs links/service consumers. Инкрементальные settings/config/docs изменения эквивалентны full rebuild; restructuring plan deterministic, read-only, masked/export-filtered и не теряет Liquibase identity. Fixtures из таблицы не означают исполнение их build scripts.
15. Multi-module map (фаза 1a): синтетический composite-fixture выше. Typed edges + evidence; три контроллера с одним view id — конфликт без вердикта; копия во втором приложении не конфликтует с первым `appClosure`; разные BOM — finding; core→flowui — finding; Mermaid-экспорт совпадает с запросом `ModuleCoupling` по узлам и рёбрам. Gradle не исполняется.

**Definition of Done MVP:**
- На fixture 3.0 работают семь by-type групп, feature-toggle и целостный Entity→Views/Roles/Changesets/Messages/Menu slice; общие/непривязанные узлы не теряются.
- Read-only Entity card показывает types/columns/relations, role policy levels, locale values, evidence/gaps и generated/unresolved; её EntityContext совпадает с preview bundle одной revision.
- Два core diagnostics: missing literal message key и «не найдено описание persistent column» для известной XML цепочки/явных physical names. Opaque/external/schema-unknown → unknown, не ложная ошибка. Не обещать распознавание «нового атрибута» без baseline.
- Из карточки доступен context-to-chat flow: проверенный Send либо явно подписанные Preview/Copy; `.cursorignore` и masking policy соблюдены. Java LSP, сборка, MCP, graph renderer и Git не требуются.
- Инкрементальные create/edit/delete обновляют дерево/карточку/findings; бюджеты измерены, один битый файл не ломает проект. Код приложения не генерируется/не исполняется.

**DoD MVP+1:** bundle grid по всем локалям, lossless WorkspaceEdit/Undo/conflicts и missing translations; stdio MCP `find_entity`, `get_entity_context`, `views_for_entity`, `roles_for_view/entity`, `check_consistency`, `list_unresolved`, `list_missing_translations` используют тот же core. Нет Profiles tool до соответствующей фазы.

**DoD фазы 1a (ROADMAP 3a, карта модулей):** на синтетическом composite-fixture видны типизированные рёбра и evidence; одинаковый view id в трёх модулях — конфликт без вердикта; копия во втором приложении не считается конфликтом первого; разные BOM и core→flowui дают findings; экспорт Mermaid совпадает с webview/`ModuleCoupling`; Gradle не исполняется.

**DoD фазы 1 (ROADMAP 3 целиком):** DoD 1a плюс архитектурная карта/config/docs, выбранные BP Diagnostics, service/consumer view и read-only restructuring plan (§7.4); Profiles как §9.6 + `get_effective_config`, role/menu checks, role heat matrix, Git overlay и on-demand rules export. Пользовательские launch/rules не перезаписываются; matrix не выдаёт policy за runtime access. **Фаза 2/backlog** принимаются отдельными stories; наличие их DTO/эскизов не является DoD MVP.

## 12. Риски и открытые решения

| Риск / вопрос | Решение или проверка до обещания поддержки |
|---|---|
| `java-parser` не покрывает нужный Java 21/25 синтаксис | Spike на реальном fixture, закрепить версию; грамматика/preview features отдельно. При ошибке partial/stale, не regex-«успех». |
| Нет classpath → внешние superclass/roles/constants | Unresolved/external + локальное наследование; Java LSP не тащить в MVP. |
| DSL Gradle произволен | Декларативное подмножество + manual roots; includeBuild/include/projectDir/buildFileName отдельно, sibling roots external до разрешения. Не запускать build scripts ради discovery. |
| Convention ошибочно объявлена правилом Jmix | BEST-PRACTICES preset opt-in, stable BP ids/legacy suppressions; single-module валиден. Module/context/layer ownership явно заданы, inferred draft требует подтверждения. |
| Architecture/service graph неполон | Три dependency DAG + injection evidence отдельно; imports не полный call graph, proxy/conditional/binary add-ons unknown. Метрики только с coverage, в backlog. |
| Restructuring plan сломал identities / deployment | Только preview/export, не moves/codegen. Entity/view/role/table/Liquibase identity и HTTP boundary перечислить как invariants; Cursor выполняет отдельную задачу с тестами. |
| Docs/config prompt injection или overwrite | Typed YAML без hooks, docs только данные; пользовательские YAML/rules не переписывать. `.cursorignore`/masking действуют и на plans/docs snippets. |
| Ошибочная семантика diagnostics | Уровни уверенности, baseline, scopes/wildcards и режим unknown. Навигатор не заменяет runtime validation/авторизацию. |
| XML positions и composition controller+XML | Spike offsets/metadata, owner vs contributor dependencies, атомарные revisions. |
| API runtime templates меняется между minors | Capability table, version-gated tests, synthetic origin; не переносить 3.1 на 3.0. |
| Полная локализация и merge add-on меню недоступны | Явный предел локальных исходников; отсутствие данных не трактовать как отсутствие функции. |
| Send context в MVP | Spike публичного Cursor API в первый день. При отсутствии — явно подписанный Preview/Copy из карточки, без заявления об auto-send; этот путь обязателен уже в MVP. |
| Scope creep: красивое дерево без новой ценности | Feature slice + Entity card + core diagnostics/context — release gates MVP; Search/Quartz/Profiles/graphs не вытесняют их. Срок 7–10 рабочих дней при ограниченном parser subset. |
| Feature grouping / дубли / ложные gaps | Package/module mapping настраивается, common/unassigned сохраняются, shared nodes — ссылки; evidence/unknown во всех проекциях. |
| Граф/матрица/overlay перегружают host | Фаза 1/2, node caps/pagination/virtualization, отдельный overlay от source graph; MVP только lightweight card. |
| Навигация/таймлайн обещают слишком много | UI map partial, route допускает deep link; timeline axis = changelog order/optional Git date, не время применения в БД. Нет runtime/call graph гарантии. |
| MCP registration в Cursor | VS Code provider API подтверждён [11], Cursor документирует свой `vscode.cursor.mcp.registerServer()` [12]; совместимость именно VS Code API, минимальные версии, lifecycle и remote host проверить. Базовый путь — stdio + `.cursor/mcp.json`. |
| Агент игнорирует diagnostics | Collection — канал публикации, не гарантия поведения модели. E2E-тест на выбранном Cursor; явный MCP `check_consistency` остаётся доступен. |
| Два процесса / несохранённые изменения | Общий npm core, но отдельные GraphStore; revisions/snapshotSource в ответах, disk refresh, budgets и версии. Live bridge — отдельное решение, не скрытое обещание. |
| MCP раскрывает лишний контекст | Roots/excludes/`.cursorignore`/лимиты, выбранная masking policy, read-only implementation, opt-in и политика клиента. Не выполнять текст из исходников как инструкции. |
| Properties roundtrip / multi-file save | Lossless tokens вместо full serialization; UTF-8/escapes/continuations fixture; проверить undo/dirty/Save All и create-file в Cursor. Неподдерживаемая кодировка — явный stop, не конвертация. |
| Rename message usages | Контекстные groups, implicit enum/entity keys и динамический Java исключают слепой replace. Полный usage refactoring позже; preview, unresolved и отдельное подтверждение обязательны. |
| Неполный Spring Environment | Cwd/locations/imports, include/groups, CLI/env, conditional beans и custom postprocessors могут менять результат. Static preview + unknownSources, без обещания runtime equality. |
| Config содержит реальные секреты | По default policy base/local/dev видны открыто, маскируются только matching keys из prod/staging files; это сознательный выбор, не fail-closed защита. Проверить off/all/custom profiles и `.cursorignore` на всех export paths; heuristics могут пропустить секрет. Хранение не регламентируется. |
| Launch перезаписал настройки / запустил prod | Ownership+hash/JSONC patches, preview, ordered picker и отдельная явная Run; selection не меняет процесс. Java debugger/ОС/Cursor compatibility — spike. |
| YAML и Binder semantics | YAML read-only сначала; ranges/anchors и lists/maps требуют тестов, запись и missing-binding diagnostics позже. |
| Таблица и внешние правки конфликтуют | Версии документов, old-value check, rebase независимых правок; конфликт ячейки требует выбора пользователя. |
| Rules устарели или правились вручную | Только on-demand regeneration, provenance/hash, stale marker, conflict → preview/новый файл; пользовательские файлы не перезаписываются. |
| IntelliJ reuse | Npm core переиспользуется в Node процессе; DTO/contract tests для PSI adapter, не прямая JVM-зависимость от TS. |
| Open VSX namespace/лицензия/название | Подтвердить publisher, выбрать лицензию (предложение: Apache-2.0), проверить отсутствие конфликта имени. |

## 13. Этапы и распространение

Нумерация «фаза 1 / 1a / 1b / фаза 2» в таблице ниже — та же, что в остальном этом документе, и соответствует ROADMAP фазам 3a / 3b / 4 (см. сводку в §1).

Сроки — оценка для одного разработчика с Cursor, не календарное обязательство. Первая полезная версия — **7–10 рабочих дней (~1–2 недели)**, не «ещё несколько дней на полный Studio». Быстрый прототип дерева за 2–3 дня сам по себе не считается MVP. При провале parser/API spike пересмотреть срок, не убрать NEW-функции молча.

| Этап | Выход / release gate | Добавочная оценка |
|---|---|---|
| 0. Spike, включён в срок MVP | Fixture 3.0, Java/XML ranges, ограничение грамматики, Send API/fallback, DTO. Не создавать отдельный продуктовый релиз «только scanner». | 0.5–1 день |
| MVP · core + by-type | Scanner/resolver/graph, семь групп, watcher, generated/unresolved, XML migration links, literal messages/policies | 2–3 дня |
| MVP · NEW vertical slice | By-feature toggle + business/package groups/common nodes; read-only Entity card и единый EntityContext | 1.5–2 дня |
| MVP · NEW agent loop | Два core diagnostics + passport gaps + Preview/Send/Copy с export filtering | 1–2 дня |
| MVP · проверка/VSIX | Fixtures, incremental equivalence, host/card/agent smoke, performance и упаковка. Общий резерв до 7–10 дней. | 1–2 дня |
| MVP+1 · после первого feedback | Messages table (PARITY, 2–4 дня) + общий npm core/stdio MCP (NEW, 2–3 дня), missing translations, same-DTO contract | ещё 4–7 дней суммарно с переиспользованием |
| Фаза 1a · архитектурный приоритет, первая поставка = ROADMAP 3a | Карта модулей с типами связей, webview + Mermaid, appClosure, checks core→flowui / BOM / дубли id (NEW, 2–3 дня); затем contexts/config/docs; BP Diagnostics (NEW, 2–3); service/consumer view (NEW, 1–2); restructuring plan (NEW, 0.5–1) | ещё 6–9 дней; gate 3a — карта модулей, затем rules/services/plan |
| Фаза 1b · следующий backlog | Profiles (PARITY, 3–5 дней); role heat matrix (NEW, 1–2); Git overlay (NEW, 2–3); rules export (NEW, 0.5–1); role/menu checks + Search/Quartz parity (1–2) | 8–13 дней, stories можно выпускать отдельно |
| Фаза 2 · исследовательский backlog (ROADMAP 4) | Срез сущности по модулям + граф только с группировкой, Mermaid тех же срезов (2–4 дня); UI navigation map (3–5); schema timeline (2–4); YAML write/config checks/usage rename — отдельная оценка после spike | ориентиры на story, не обещание общего срока |
| Backlog без даты | Architecture metrics (NEW), runtime bridge/Dynamic Model (NEW), IntelliJ port (PARITY), programmatic Quartz schedules, persistent cache, Kotlin application scanner | оценить после подтверждения спроса/контракта |

**Почему такой порядок:** сначала дешёвые новые проекции уже нужной модели и проверяемый агентный feedback; затем два явно востребованных интерфейса — translations и MCP. После MVP+1 приоритет — архитектурные ownership/config и проверки границ, чтобы агент не продолжал смешивать core/UI; это добавляет 6–9 дней к фазе 1, не к MVP/MVP+1. Фаза 1a/1b — очереди одного этапа, суммарный ориентир 14–22 дня, не параллельное обещание. Управление профилями/права/review используют стабилизированные grid/queries. Графы, навигация и timeline добавляют нетривиальную семантику/renderer и не должны превращать первый выпуск в многомесячную копию IDE. Полный runtime/classpath/Gradle/Binder/Liquibase SQL анализ не входит ни в оценку MVP, ни в его гарантии.

Целевой репозиторий: `github.com/stasmakarov/jmix-navigator`; целевая структура после выделения ядра — `packages/core`, `packages/vscode-extension`, `packages/mcp-server`, `test/fixtures`, `docs/DESIGN.md`. Внутри core сохраняются scanner/model/resolver/checks/queries; media и IDE features принадлежат extension. Создание репозитория и публикация — отдельные действия; данный документ ничего не публикует.

Дистрибуция: versioned VSIX в GitHub Releases и Open VSX; `@vscode/vsce` для упаковки, `ovsx` для публикации после регистрации namespace. Версии инструментов фиксируются при реализации по актуальной документации. CI: lint/typecheck → unit/integration → packaging smoke → артефакт; публикация только по подтверждённому release, публикационные credentials в секретах CI (это не требование к хранению credentials локального Jmix-приложения). Минимальную версию VS Code выбирать по проверенной совместимости Cursor, без зависимости от Java extensions. README: supported versions, known limitations, screenshots, установка и воспроизводимые benchmark numbers.

После MVP — статья на Хабре от автора: «Предметный навигатор Jmix для Cursor без генерации кода». Для первой статьи показать by-type/feature toggle, Entity card, контекст из карточки и цикл «агент сгенерировал → diagnostics → исправление», generated/unresolved, ограничения статического анализа и ссылки на Open VSX/GitHub. MCP/rules и остальные backlog-возможности пометить будущими до их релизов. Статья и release публикуются отдельно после одобрения, не в рамках подготовки дизайна.

## Источники и статус проверки

Документация открыта при подготовке 11.11.2026 (Europe/Moscow); URL без версии может меняться. Release 3.0 — основание для базовой платформы; текущие тематические страницы требуют проверки отметок minor-version. Архитектурные решения и бюджеты выше — проектные предложения, а не утверждения документации Jmix.

[1]: https://docs.jmix.io/jmix/whats-new/release-3.0.html
[2]: https://docs.jmix.io/jmix/flow-ui/views/view-templates.html
[3]: https://docs.jmix.io/jmix/flow-ui/views/view-annotations.html
[4]: https://docs.jmix.io/jmix/security/resource-roles.html
[5]: https://docs.jmix.io/jmix/search/index-definitions.html
[6]: https://docs.jmix.io/jmix/quartz/index.html
[7]: https://github.com/stasmakarov/jmix-org-model/blob/master/org-model-demo/build.gradle
[8]: https://github.com/stasmakarov/jmix-org-model/blob/master/org-model-addon/build.gradle
[9]: https://github.com/stasmakarov/jmix-org-model/blob/master/build.gradle
[10]: https://code.visualstudio.com/api/language-extensions/programmatic-language-features#provide-diagnostics
[11]: https://code.visualstudio.com/api/extension-guides/mcp
[12]: https://cursor.com/docs/context/mcp
[13]: https://cursor.com/docs/context/rules
[14]: https://docs.jmix.io/jmix/3.0/localization/message-bundles.html
[15]: https://code.visualstudio.com/api/extension-guides/custom-editors
[16]: https://docs.spring.io/spring-boot/appendix/application-properties/index.html
[17]: https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Properties.html
[18]: https://docs.spring.io/spring-boot/4.0/reference/features/profiles.html
[19]: https://docs.spring.io/spring-boot/4.0/reference/features/external-config.html
[20]: https://docs.spring.io/spring-boot/4.0/gradle-plugin/running.html
[21]: https://code.visualstudio.com/docs/java/java-debugging
[22]: https://docs.jmix.io/api/3.0/io/jmix/flowui/ViewNavigators.html
[23]: https://docs.jmix.io/api/3.0/io/jmix/flowui/DialogWindows.html
[24]: https://docs.jmix.io/jmix/3.0/flow-ui/actions/list-actions.html
[25]: https://docs.jmix.io/jmix/flow-ui/vc/components/dataGrid.html
[26]: https://docs.jmix.io/jmix/flow-ui/views/opening-views.html

- [Release 3.0][1]: Java 21/25, Boot/Vaadin, Kotlin DSL, Dynamic Model, templates, Search/Quartz в Studio, app-info.
- [Runtime View Templates][2], [View Annotations][3]: связь Java/XML, generated menu, экспериментальный статус, граница 3.1 для Read API.
- [Resource Roles][4]: class/name targets, scopes, wildcard и наследование; [Row-level Roles](https://docs.jmix.io/jmix/security/row-level-roles.html): JPQL/predicate restrictions.
- [Index Definitions][5], [Quartz][6]: реальные маркеры артефактов и отличие определения класса от runtime-конфигурации.
- [`java-parser` — CST](https://www.npmjs.com/package/java-parser?activeTab=readme); [fast-xml-parser: metadata offsets](https://github.com/NaturalIntelligence/fast-xml-parser/pull/729). Версии и точный adapter API утвердить по spike; это не основание обещать полную грамматику Java 25.

- [VS Code Diagnostics][10], [MCP developer guide][11]: `createDiagnosticCollection`, точное имя MCP provider API и contribution point; это не подтверждение совместимости Cursor.
- [Cursor MCP][12]: stdio, `.cursor/mcp.json`, interpolation и документированный `vscode.cursor.mcp.registerServer()`; [Cursor Rules][13]: `.mdc`/frontmatter и режимы применения. Открыты при обновлении 11.11.2026 (Europe/Moscow); runtime-проверка API в Cursor ещё не выполнена.

- [Jmix 3.0 Message Bundles][14]: base-package location, UTF-8, available-locales, groups/enum keys, additional bundles, MessageBundle и XML `msg://`/`messagesGroup`; [Custom Editor API][15]: TextDocument/WorkspaceEdit и single-resource lifecycle.
- [Spring Boot properties][16]: default `spring.messages.encoding=UTF-8`; [Java Properties][17]: escapes/continuations и отличие Reader от ISO-8859-1 InputStream. Проверены при обновлении 11.11.2026 (Europe/Moscow); runtime undo/save multi-file grid в Cursor ещё требует spike.

- [Spring Boot 4.0 Profiles][18], [Externalized Configuration][19]: активные/default/include/groups, допустимые документы, Config Data precedence/locations/imports, YAML/multi-document и binding limits; [Gradle bootRun][20]: `--args` для profile switch; [Java debugging][21]: реальные поля launch config и требования debugger. Проверены при обновлении 11.11.2026 (Europe/Moscow); запуск и редактирование конфигурации этим документом не выполнялись.

- [ViewNavigators 3.0][22], [DialogWindows 3.0][23], [List actions][24], [DataGrid detail renderers][25], [Opening Views][26]: проверены при обновлении 11.11.2026 (Europe/Moscow). Текущие тематические страницы могут содержать 3.1 additions; 3.0 методы подтверждены versioned API, renderers — также Release 3.0. NEW/PARITY — оценка относительно baseline tree, не полный аудит конкурентов.

[27]: https://docs.jmix.io/jmix/3.0/modularity/creating-add-ons.html
[28]: https://docs.jmix.io/api/3.0/io/jmix/core/annotation/JmixModule.html
[29]: https://docs.jmix.io/jmix/3.0/data-model/db-migration.html
[30]: https://github.com/stasmakarov/nonconformity/blob/df2daf540aa18718efdf2b961578a5769babcbe0/build.gradle
[31]: https://github.com/stasmakarov/nonconformity/blob/df2daf540aa18718efdf2b961578a5769babcbe0/settings.gradle
[32]: https://github.com/stasmakarov/multi-reestr-helper/blob/27491e05677ce034948d6f35230235decef13121/build.gradle
[33]: https://github.com/stasmakarov/multi-reestr-helper/blob/27491e05677ce034948d6f35230235decef13121/settings.gradle
[34]: https://github.com/stasmakarov/agentic-enterprise/blob/8243c1b8f42f0f6d103febb4edc5c716e0328253/settings.gradle
[35]: https://github.com/stasmakarov/agentic-enterprise/blob/8243c1b8f42f0f6d103febb4edc5c716e0328253/addon-org-model/build.gradle
[36]: https://github.com/stasmakarov/agentic-enterprise/blob/8243c1b8f42f0f6d103febb4edc5c716e0328253/demo/org-model-demo/build.gradle
[37]: https://github.com/stasmakarov/digitilius-llm-connection/blob/8b07f83e4aced68597723562bc4c23d576e55974/settings.gradle

Архитектурное дополнение проверено 11.11.2026 (Europe/Moscow): [Creating Add-ons 3.0][27], [JmixModule API 3.0][28], [DB migration 3.0][29], [Message bundles 3.0][14] и GitHub source trees/build/config files, перечисленные в [BEST-PRACTICES.md](BEST-PRACTICES.md). BP-xx, YAML schema, budgets и структура модулей — предлагаемый контракт Navigator, не новые API Jmix. BPMN out of scope.
