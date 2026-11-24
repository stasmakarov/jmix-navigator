from pathlib import Path
import json,re
D=json.loads(Path('/workspace/jmix-skill-audit.json').read_text());R=json.loads(Path('/workspace/jmix-skill-audit-rubric.json').read_text())
sha='118586443c0418c89ad63231e35433604c683e82';base=f'https://github.com/jmix-framework/jmix-agent-toolkit/blob/{sha}/'
quotes=[]
def source(n,fragment):
 t=D[n]['text'];pat=re.escape(fragment).replace(r'\ ',r'\s+');m=re.search(pat,t)
 assert m,(n,fragment)
 a=t[:m.start()].count('\n')+1;b=t[:m.end()].count('\n')+1
 quotes.append({'skill':n,'fragment':fragment,'start':a,'end':b})
 return f'[{n}/SKILL.md:{a}'+(f'–{b}' if b>a else '')+f']({base}{D[n]["path"]}#L{a}'+(f'-L{b}' if b>a else '')+')'
def q(n,fragment): return f'«{fragment}» — '+source(n,fragment)
rows=[
('jmix','drop','H01/H02: каждый task закрывается clean test; навязанный fan-out skills, «skill wins».','Оставить короткую карту связанных артефактов, не authority hierarchy и не gates.'),
('jmix-create-project','trim','Свой ./gradlew test — один раз после scaffold (L79–81), не после edits; install.sh | bash без pin (L34).','Exact CLI version/path semantics, --non-interactive, --no-git; только разовое создание.'),
('jmix-create-entity','trim','H02 через router; проверки всех dialects и Studio index parity без scoping; E06/E09.','Metadata.create, inherited ids/columns, mandatory reference metadata, collections; удалить общую JPA лекцию и повторные audits.'),
('jmix-create-enum','keep','Своих тяжёлых команд нет. grep/head — необязательный поиск precedent, не test suite.','EnumClass<T>→field→DDL chain, stable id, inherited enum convention; ~920 tokens — разумный on-demand recipe.'),
('jmix-create-dto-entity','trim','H02/H07; повторяет API/static preflight (L94–107). Своего clean test нет.','Jmix DTO vs record, JmixId/JmixProperty, mandatory metadata, отсутствие Liquibase для DTO.'),
('jmix-create-service','drop','H01: “context-load test” после любого service (L113); основной текст — generic DI/transaction/thin UI.','Вынести 3 строки: save result/saveWithoutReload, EntityStates.isNew, background auth; E05.'),
('jmix-create-list-view','trim','H11: очистка user settings перед проверкой; автоматические UX additions; E07/E10.','DefaultMainViewParent, lookup optionality, url-facet↔component ids, super lifecycle, saved settings precedence.'),
('jmix-create-detail-view','trim','H02; трижды type audit; blanket “Always declare both” actions вместо task scope.','Enum vs reference fields, itemsQuery shape/format, Boolean required=false, BeforeSaveEvent pause/resume, inactive-tab validation.'),
('jmix-create-composition-detail-view','trim','E03: обязательно создавать physical child Java+XML; H02 inherited.','Property-bound child container, parent plan/context, child view grant. ~1k tokens, исправить template exception.'),
('jmix-add-dialog-detail-flow','trim','E01: ошибочный запрет manual-param loader под auto=true; recipe-specific test ожидания выданы за общий запрет dialog chain.','Таблица parent DataContext vs independent commit — сильная часть; reload loader только после SAVE; реальные handler signatures.'),
('jmix-create-fragment','keep','Compile host/fragment и targeted host test (L147–149) соразмерны; убрать только inherited H01.','Fragment-specific facets, provided ids, root generic, host lifecycle timing; справочник по фиче, не глобальный prompt.'),
('jmix-create-resource-role','trim','E07: “EVERY role” обязан MODIFY; скан всей security вместо effective grants; одна тема повторена 5 раз.','Additive roles, UI login, dialog view vs menu, JPQL root/predicate nested, attribute policies не DataManager field-level защита.'),
('jmix-create-liquibase-changelog','trim','H02; E08 baseline ANY, E06 parity/VERSION; add-on smoke после каждого schema task избыточен без impact.','Reachable add-on includes, inherited columns, populated-table backfill; добавить soft-delete uniqueness. Studio-only generation НЕТ.'),
('jmix-add-i18n-keys','trim','H06: читать secondary bundles целиком; framework UI walk не нужен для каждой новой подписи; E02.','Official translation dependency/BOM, group/key and formatMessage, locale consistency — после исправления примеров.'),
('jmix-configure-fetch-plan','trim','Per-property preflight + inspections повторены; собственный “smallest test” (L220–222) разумен. E04.','Partial locals vs lazy refs; InstanceName dependencies, narrow nested plan, query-count вместо догадок. EclipseLink blanket claims версионировать.'),
('jmix-add-entity-event-listener','trim','E11: external cleanup BEFORE parent delete против собственного AFTER commit; global replacement @TransactionalEventListener без phase context.','Deleted changes/old reference ids; Saving vs Changed timing, отсутствие child event при DB cascade — ценно, workaround исправить.'),
('jmix-run-background-code','keep','Собственный test одного entry path обоснован; H01 для всех остальных edits — не отсюда.','Authentication boundary/proxy self-call; тест без auth вокруг вызова. System user — осознанные privileges, не auto-fix любой интеграции.'),
('jmix-create-test','trim','H08: twice back-to-back и blanket ban @Transactional; при этом L12–21 требуют smallest test — конфликт с router.','UiTest real user/initial view, inactive tabs, dialogs/fragment helpers, stale-version cleanup, shared HSQLDB. Оставить отдельным testing cookbook.'),
('jmix-verify-api-symbol','trim','H07: доказательство каждого нового symbol; “~1 second” не benchmark; много повторной маршрутизации.','Resolved-version API/XSD, остановиться на первом достаточном evidence; локальный precedent shortcut уже предусмотрен.'),
('jmix-ide-static-analysis','drop','H03/H04: compile regardless + per-file loops/probe; E09 ложные blockers.','Сохранить идею Java≠XML и проверку правильного worktree/IDE once. Заменить риск-ориентированной policy + Diagnostics, не grep-валидатором.'),
('jmix-verify-bootrun','drop','H01/H05/H09: clean --no-daemon test, обязательный render, Actuator, restart/polling, cleanup без ownership.','Вынести одно: context≠render≠permissions, читать первый root cause, runtime check лишь изменённого risky path.'),
('jmix-style-ui','trim','Для одной CSS правки загрузка ~3.6k tokens + JAR inventories + browser walk; E12 tail -1.','Aura/Lumo не взаимозаменяемы, Jmix CSS layer, unitless radius, computed style. Большая часть — generic CSS; справочник по запросу.'),
('jmix-migrate-theme-to-aura','trim','H10: обязательные human reference/login и clean vaadinClean; “gitignored → safe delete”. Это manual-only one-off, НЕ policy каждой правки.','Полезный migration checklist: Aura entrypoints, compatibility flag, utility classes, MainView CSS. Сохранить отдельно, с безопасным cleanup/scaffold source.')]
assert len(rows)==23
T=[]
for n,v,h,u in rows:
 num=format(D[n]['tokens'], ',').replace(',', '\u202f')
 T.append(f'| [{n}]({base}{D[n]["path"]}) | **{v}** | {num} | ~{R[n]}% | {h.replace(chr(124), chr(92)+chr(124))} | {u.replace(chr(124), chr(92)+chr(124))} |')
# no replacement of commas in prose: only cosmetic narrow spaces in numbers above are not source quotes
text='''# Jmix Agent Toolkit: критический аудит для практики Cursor

**Автор обзора:** для Станислава Макарова. **Дата:** 11.11.2026, Europe/Moscow (UTC+3). **Snapshot:** [v3, commit `118586443c0418c89ad63231e35433604c683e82`](https://github.com/jmix-framework/jmix-agent-toolkit/tree/118586443c0418c89ad63231e35433604c683e82), последний commit 06.11.2026 14:53 MSK; `content/` — 05.11.2026 16:54 MSK. Повторный tree lookup v3 дал тот же snapshot файлов.

## 1. Вердикт без дипломатии и без домыслов

**Как обязательный workflow для опытного Cursor — не рекомендую.** Toolkit превращает локальную правку в многоступенчатую QA-процедуру: читать набор связанных рецептов, подтверждать symbols, инспектировать каждый файл, компилировать, затем **clean full test** и отдельно render. В нём есть полезный Jmix cookbook, но нет бюджета проверки по impact, замера выигранного времени или доказательства превосходства над Cursor без skills. Для зрелого проекта default workflow способен стоить дороже самой правки и провоцирует ненужные изменения build/config.

Опыт Станислава («Cursor и так пишет хорошо; full test мешает») согласуется с конкретными директивами ниже. Однако мотив «быстро сделали ради маркетинга» и оторванность авторов от разработки по Markdown доказать нельзя. Есть и явно практические находки — parent DataContext, UiTest pitfalls, stale resources. Критика относится к тексту и поведению, которое он предписывает, не к людям.

**Scope:** полностью прочитаны все **23 SKILL.md v3**, все их cross-links на другие skills и `content/guidelines-block.md`; canonical bodies сверены с Git blob hashes. В skill directories нет дополнительных локальных referenced files/scripts: знания находятся inline. Внешние API/docs/CLI links проверялись выборочно по спорным утверждениям, не рекурсивно все внешние repositories. Установка, Gradle, приложение, DB, migrations и browser walks не запускались. `v2` и legacy migration packs не предмет этого повторного аудита.

Ниже пути skills всегда имеют префикс **`content/skills/`**; ссылки закреплены на snapshot, номера строк — исходного GitHub файла, не wrapper tool. Кавычки содержат проверенные буквальные фрагменты; переносы строк в длинных цитатах схлопнуты.

## 2. Дорогие и опасные директивы: evidence → дешёвая замена

### H01. Полная очистка и suite — обязательный финал любого artifact task

'''
text+=q('jmix-verify-bootrun','./gradlew --no-daemon clean test')+'; '+q('jmix','Gate 2 is `clean test`.')+'''

`clean` сбрасывает outputs/up-to-date state (build cache может частично спасти), `test` без фильтра выбирает всю соответствующую suite, `--no-daemon` лишает reuse постоянного daemon между вызовами и может создавать single-use daemon. Более того, static skill требует compile непосредственно **перед clean test**, который уничтожает его outputs. Это не «test после каждого нажатия клавиши»: формулировка — после artifacts/task; при agent micro-tasks эффект практически тот же.

**Замена:** один incremental compile затронутого module на связный batch + `:module:test --tests 'package.Class.method'`. Для composite — правильный included build root, не root suite на все приложения. Context/migration test только при соответствующем impact; полная suite — отдельный integration checkpoint/CI. `clean` только для доказанного stale output, daemon policy — настройка среды, не универсальный запрет reuse.

### H02. Обязательная загрузка handbook и неправильная иерархия authority

'''
text+=q('jmix','For EACH artifact, READ the matching skill')+'; '+q('jmix','Where they disagree, the skill wins')+'''

Router требует для нового entity entity+changelog+role+i18n, UI добавляет list/detail; затем verification skills. Это ~**24.3k** tokens без views, ~**32.1k** с list/detail, ещё до исходников задачи, tests и logs. Generic шаблон packages/roles не должен побеждать явную архитектуру и actual version. `guidelines-block.md` начинает этот workflow для изменения **ANY file**, без исключения docs/messages-only.

**Замена:** компактная scoped rule + Navigator context владельца; примеры читать только при реальном сомнении. Сохранять budget на проверяемые facts, не на повторное обучение CRUD. Project decisions/API нужной версии важнее ошибочного skill; конфликт сообщать, не «исправлять» архитектуру под шаблон.

### H03/H04. Compile regardless, per-file loops и проверка самого инспектора

'''
text+=q('jmix-ide-static-analysis','Run it regardless — it is cheap')+'; '+q('jmix-ide-static-analysis','Run it on EVERY file, not a sample')+'; '+q('jmix-ide-static-analysis','Check a file with a known diagnostic in the intended project.')+'''

Далее предлагается disposable descriptor с намеренной ошибкой, когда иначе inspection не подтверждён. Правильно не доверять wrong worktree/empty tool result, но проверку capabilities надо делать один раз на IDE/project session, не превращать в мутацию приложения при каждой мелочи. Per-file «else compile» допускает повторные компиляции и для resource edits; candidate grep требует объяснить каждый hit во всём `src/main`, а не только diff.

**Замена:** batch inspections изменённых файлов, cache подтверждённого project/worktree; Java compile один раз при Java impact. XML/messages — parser + changed references/Diagnostics; не создавать probe в runtime-indexed resource root. Не добиваться нуля legacy warnings нерелевантным рефакторингом.

### H05. Render превращается в инфраструктурную задачу

'''
text+=q('jmix-verify-bootrun','Gate 3 — render walk (REQUIRED for every view/role you created or changed)')+'; '+q('jmix-verify-bootrun','Jmix projects do NOT bundle Actuator by default — add the dependency and')+'; '+q('jmix-verify-bootrun','curl --retry-connrefused --retry 40 --retry-delay 2 -sf -m 5')+'''

Есть альтернативы (`@UiTest`, existing log signal), но first-choice workflow предлагает ради проверки изменить dependencies/application properties. Заголовок/description при этом называют Gate 3 optional. Curl retry recipe может потратить ~80 секунд только на задержки, при 41 попытке по 5 секунд — до ~285 секунд без результата. Full role/view walk и fixture setup не масштабируются на каждую подпись.

**Замена:** один targeted UiTest для wiring либо smoke изменённого UI path при действительном runtime риске; existing app/readiness без добавления Actuator, ограниченный deadline. Не требовать browser от headless core. Если restart нужен — один в конце batch, согласованный для owner-managed process; отсутствующий render честно `unverified`, не повод бесконечно расширять задачу.

### H06. Один message key → чтение всех локалей целиком

'''
text+=q('jmix-add-i18n-keys','Read each such `messages_<locale>.properties` file complete, not only the lines')+'''

Три secondary bundles × 1 000 строк × 50 chars = **~37.5k tokens** перечитывания ради одной подписи (пример размера, не замер проекта). Toolkit допускает перевести только новые keys и записать остальные gaps — не требует переводить всё, но полный review всё равно предписывает.

**Замена:** set-diff ключей/placeholder checks выполняет scanner; LLM получает changed keys + небольшие соседние группы. Полный translation audit — самостоятельная задача, не скрытый scope каждого edit. Framework locale smoke нужен при смене localization setup, не при каждом caption.

### H07. Preflight каждого незнакомого symbol, без лимита на lookup

'''
text+=q('jmix-verify-api-symbol','Skip it only when you can point at the same exact symbol')+'; '+q('jmix-verify-api-symbol','A verification check takes ~1 second;')+'''

Один API lookup полезен, особенно для XML attrs/icon names; универсальная цена «~1 second» не доказана. Для 20 сомнений × 1–2 docs calls × 500–2 000 result tokens = **10–80k tokens** только ответов (модель сценария). Не скрывать, что в skill **уже есть** хорошие local-source short-circuit и stop-at-first-confirmation; проблема — overly broad trigger, не обязательный remote lookup при любом symbol.

**Замена:** reuse verified patterns, version-scoped cache и один lookup на конкретную неоднозначность; Java symbols обычно проверит incremental compiler. Для строковых ids/XSD/property names полезнее scanner/exact-version reference, чем 20 отдельных поисков.

### H08. Двойной прогон и запрет rollback tests

'''
text+=q('jmix-create-test','Run the single class twice back-to-back')+'; '+q('jmix-create-test','No `@Transactional` on the test class or methods')+'''

Повторить integration context может удвоить время. Повторный Gradle command бывает UP-TO-DATE; новый test JVM с in-memory DB может стереть leak — «второй зелёный» не доказательство. Blanket ban `@Transactional` навязывает committed fixtures, reload/delete/FK-order teardown и собственные leaks там, где rollback test достаточен. Для commit listeners/async/UI отдельные committed tests действительно нужны [Spring TX][spring-tx].

**Замена:** сохранить существующую test isolation strategy; один focused run. Только при leak regression — explicit repeated execution в нужном shared context/DB с assertions, что проверяет второй проход. Не менять всю тестовую архитектуру ради checkbox checklist.

### H09. Небезопасный cleanup, не просто медленный workflow

'''
text+=q('jmix-verify-bootrun','kill whatever holds it')+'; '+q('jmix-verify-bootrun','Remove the entire `.jmix/conf/` directory if it exists.')+'''

Skill выше правильно запрещает трогать owner-managed process, но «whatever holds it» шире конкретного agent-owned PID и опасно при race/смене владельца порта. Blanket removal `.jmix/conf` не проверяет ownership/содержимое: stale hot-deploy class — диагностическая гипотеза, не разрешение удалить любую найденную конфигурацию. Раньше обзор недостаточно выделил эти директивы.

**Замена:** управлять только своим process tree; при занятом порте остановиться/выбрать свободный по договорённости. Сначала доказать source/built/runtime mismatch; isolated output или backup + согласованная точечная очистка. Не запускать эти рекомендации автоматически.

### H10/H11. Рецепты, требующие человека и удаления его состояния

'''
text+=q('jmix-migrate-theme-to-aura','Ask the user for a reference Aura project')+'; '+q('jmix-migrate-theme-to-aura','Those paths are gitignored, so deleting them by hand is safe.')+'; '+q('jmix-create-list-view','clear the stored settings for that view (`FLOWUI_USER_SETTINGS`) before verifying.')+'''

Aura recipe ещё просит user login; это лишняя human dependency для согласованного disposable fixture, но безопасная обработка реальных credentials всё равно обязательна. Reference scaffold можно брать из официального template нужной версии, а не заставлять архитектора создавать его в Studio. `.gitignore` не означает «можно уничтожить». Saved settings действительно перекрывают XML, но автоматически стирать developer preferences — не нормальный verification step.

**Замена:** versioned scaffold reference; test account/profile, принадлежащие проверке settings, approved generated-path cleanup. `clean vaadinClean` при реальной смене frontend theme может быть оправдан **один раз**; не распространять на CSS edits. У Aura skill есть `disable-model-invocation: true`: он manual-only, обычный CRUD сам по себе не должен его загружать.

### Чего в исходниках НЕ найдено

- Нет общего требования запускать буквально `./gradlew build`; реальная проблема — обязательный **`clean test`**.
- Нет обязательного `bootRun` для Gate 2 — skill его прямо **запрещает**, справедливо избегая foreground hang; Gate 3 использует background app.
- Нет требования рестарта после любого edit: existing app разрешён; согласие на чужой restart — правильное safety ограничение. Ненужный verification plan лишь создаёт лишние поводы для него.
- Нет Studio-only генерации Liquibase: skill описывает ручной XML/new changeset/includes. Studio round-trip используется для index parity, не как единственный generator.
- Нет общего «спроси пользователя перед каждым файлом»; чрезмерные вопросы обнаружены в Aura path. Safety approvals не следует отменять ради скорости.
- `jmix-create-test` прямо говорит **“Choose the smallest test type” / “Run the smallest relevant Gradle test command”** (L12/L21). Его нельзя обвинять в безусловной full suite: он конфликтует с более жёстким router/bootrun.

## 3. Временная цена: модель, не выдуманный benchmark

| Работа | Предписанный маршрут | Дешёвый маршрут / условный бюджет |
|---|---|---|
| Изменён один service | Compile + clean whole test suite; возможный inspection loop | Один incremental compile + один affected test. При `compile=10 s`, `targeted=45 s`, `clean+suite=330 s`: **340 s против 55 s**, ~6× только проверки. Эти числа — допущения для расчёта, не результаты запуска. |
| Пять маленьких agent tasks | Пять task-level gates при буквальном следовании router | На тех же допущениях ~28 мин против ~4.6 мин, ещё лучше один batch. Измерить собственные `--profile`/CI timings, не обещать этот коэффициент всем проектам. |
| Caption/XML binding | Те же global gates, хотя compile не проверяет XML | Changed refs/keys за один scanner pass; один targeted runtime smoke при семантическом изменении. Не “skip all checks”. |
| Новый add-on/migration/security boundary | Полная suite всё равно не доказывает новый путь | Context + миграция на нужном dialect / effective-user test нового пути. Может быть дорогим, но имеет конкретную причину, в отличие от suite ради мелкого edit. |

Отдельно считать startup/dependency download/SQL/container/frontend и tokens logs. Cold/warm окружения могут различаться на порядки. Не добавлять `--rerun-tasks`, browser, чистку cache или новый context test «для уверенности» без конкретного failure mode.

## 4. Ошибки, противоречия и устаревшие универсальные правила

| ID | Evidence | Практический вывод |
|---|---|---|
'''
errors=[
('E01 · **новое, подтверждено docs**',q('jmix-add-dialog-detail-flow','A manual-`:param` loader (anything not `:container_*`/`:component_*`) placed under `<dataLoadCoordinator auto="true"/>` — it fires unbound at view open and throws.'),'[DataLoadCoordinator 3.0][dlc] говорит обратное: arbitrary param в main query **предотвращает** automatic trigger. Сам manual load без parameter всё ещё ошибочен; params внутри condition имеют другой режим. Не отключать исправный coordinator и не ставить ложный Diagnostic.'),
('E02 · i18n',q('jmix-add-i18n-keys','createOrderButton.text=Create order'),'В “Exact Reference Audit” (L133–138) этот ungrouped key сопоставлен `msg://createOrderButton.text`. Для обычной view group нужен `package/key` либо **msg:///key**; [docs][messages] описывают три формы, skill — две. Нет additional bundles/UTF-8 guidance.'),
('E03 · Jmix 3 omission',q('jmix-create-composition-detail-view','separately created view — controller + XML'),'[Release 3.0][release] поддерживает Runtime View Templates. Resolvable child target нужен, но отдельные Java/XML не универсально обязательны. Иначе skills создают дубли и Navigator даёт false missing-view.'),
('E04 · fetch-plan overclaim',q('jmix-configure-fetch-plan','.add("customer")                   // WRONG for a reference: EMPTY nested plan'),'[Fetching Data 3.0][fetch] сам показывает .add("customer"). Overload валиден; запрет как универсальный framework law не обоснован. Проверять partial/detached consumer path. Claims о BATCH/JOIN NPE и subclass loading требуют exact-version reproducer, не hard ban на все 3.x.'),
('E05 · **новое, терминологически неверно**',q('jmix-create-service','returns the fresh managed copy'),'DataManager работает с detached entities, не обещает JPA-managed return. [Entity Log 3.0][entity-log] прямо отличает DataManager от EntityManager. Возвращённую saved instance использовать правильно; вывод “дальше dirty checking” — нет.'),
('E06 · convention выдан за law',q('jmix-create-liquibase-changelog','Every index in a changelog must also exist as an `@Index`')+'; '+q('jmix-create-liquibase-changelog','- Missing `VERSION`.'),'Functional/partial/system indexes и unique constraints не сводятся к @Index; VERSION — trait, не обязательный столбец каждой persistent model. Пробел soft-delete UNIQUE остаётся: [docs][soft-delete] показывают dialect-aware решение; стандартный UNIQUE блокирует reuse удалённого значения.'),
('E07 · **новое, security overgrant**',q('jmix-create-resource-role','Apply this to EVERY role consistently.'),'CREATE ⇒ editable MODIFY относится к **effective UI grants**, не каждому interface отдельно. Сам skill объявляет additive roles (L10–14); другая assigned role может дать MODIFY. DataManager-only create вообще не эквивалентен UI form. Не “чинить” grep-ом каждую роль расширением доступа.'),
('E08 · unsafe baseline inference',q('jmix-create-liquibase-changelog','That marker is there so the baseline can be APPENDED TO in place'),'validCheckSum ANY не доказывает проектный baseline contract и не разрешает переписывать arbitrary applied history. Нужны explicit policy + fresh/upgrade DB tests; default immutable migrations. [Liquibase checksums][checksums].'),
('E09 · **новое XML + прежний Java false positive**',q('jmix-ide-static-analysis','Any BOM, whitespace, or stray content before the first `<` is a defect')+'; '+q('jmix-ide-static-analysis',"head -1 \"$f\" | grep -q '^package '"),'[XML 1.0 §§2.8/4.3.3][xml] разрешает UTF-8 BOM и Misc/whitespace перед root без XML declaration. Whitespace перед самой declaration — отдельная ошибка, не весь prolog. Java comments/license перед package тоже валидны. Парсер вместо BAD prolog/MISSING package по first byte/line. “Every @NotNull needs default” (L146) тоже чрезмерно.'),
('E10 · противоречие compiler/runtime',q('jmix-create-list-view','The wrong event type fails `compileJava` with an argument type mismatch'),'Для annotation-dispatched handler Java compiler сам не проверяет контракт @Subscribe event type. Dialog skill (L225–239) правильно описывает reflective runtime argument mismatch. Не считать green compile доказательством корректной подписки.'),
('E11 · **новое, риск потери файла**',q('jmix-add-entity-event-listener','belongs AFTER commit, however required it is.')+'; '+q('jmix-add-entity-event-listener','BEFORE the parent delete is requested (load the children, clean up, then remove the parent,'),'Собственные советы конфликтуют: при cleanup внешнего файла до parent DB delete rollback оставит row без файла — ровно риск, который skill объясняет выше. До cascade собрать metadata/записать transactional outbox, irreversible cleanup после успешного commit с retry. Не искать отсутствующие child events и не удалять заранее.'),
('E12 · **новое, version mismatch**',q('jmix-style-ui',"JAR=$(find ~/.gradle/caches -name 'vaadin-aura-theme-*.jar' | grep -v sources | tail -1)"),'Это произвольный cache entry, не resolved version; противоречит собственному разделу и verify-api-symbol. Не выбирать JAR по порядку filesystem. Cache конкретный artifact/version, dependencyInsight узкой configuration только когда надо.'),
('E13 · gate/test overclaim',q('jmix-verify-bootrun','Gate 3 (optional)')+'; '+q('jmix-verify-bootrun','it is NOT optional when you created or changed one.'),'В одном файле optional ↔ mandatory для типового UI task. “No @Transactional” и “second green proves” из H08 — не framework требования, а частная test strategy.'),
('E14 · minor editorial/compatibility',q('jmix-create-entity','Spring Boot 3 uses `jakarta.*`, never `javax.*`'),'Ветка v3 реально на Boot 4; imports остаются правильными, это редакционный хвост, не сломанный API. Отдельных minJmixMinor capabilities у skills нет. list_read существует в API 3.0 — прежнее подозрение на этот action не является ошибкой.')]
for a,b,c in errors:text+=f'| {a} | {b.replace(chr(124), chr(92)+chr(124))} | {c.replace(chr(124), chr(92)+chr(124))} |\n'
text+='''
Это аудит claims, не список воспроизведённых Jmix bugs. Документированные противоречия отмечены отдельно от version-sensitive непроверенных runtime recipes. Frontmatter CI проверяет discoverability/YAML, не correctness всех Java/XML/SQL examples; поэтому императивный тон “never/always” не заменяет regression fixtures.

## 5. Каждый skill: verdict, размер, избыточность, цена и польза

**Метрика:** все Unicode characters полного SKILL.md (включая frontmatter/code) / 4, с округлением; не bytes/4, не tokenizer measurement. Всего **252 266 chars ≈63.1k tokens**, UTF-8 размер 253 236 bytes. При progressive discovery все bodies не загружаются одновременно: сумма — upper bound handbook, не каждый запрос.

**R% — экспертная оценка сокращаемого текста для опытного Cursor:** generic framework explanations + семантические повторы + verbose metaworkflow, которые можно убрать/заменить короткой ссылкой без потери Jmix gotchas. Это не эксперимент “модель уже знает X%”; погрешность порядка ±10 п.п. **keep** = оставить on-demand recipe вне обязательного router; **trim** = сжать/исправить и загрузить только по теме; **drop** = убрать файл как обязательную инструкцию, ценные строки перенести в минимум. Ссылки H/E выше дают буквальные quotes/paths; “inherited H01” не означает, что команда написана внутри этого skill.

| Skill: `content/skills/<name>/SKILL.md` | Verdict | ≈tokens | R | Вредные/дорогие инструкции | Уникальная добавочная ценность |
|---|---|---:|---:|---|---|
'''+ '\n'.join(T)+'''

**Взвешенный R = ~50.5%, разумно читать как “около половины”, не 50.5% точности.** Особенно мало добавочной ценности у generic service template и повторных проверочных манифестов. При этом literal copy-paste почти не найден: нормализованные повторные строки ≥60 chars, считая только повторные occurrences, — 945 chars, **~0.4% всего текста** (0.5% длинных строк). Большая избыточность — **смысловая и workflow**, не десятки одинаковых абзацев. Нельзя честно писать «90% скопировано».

Повторные темы с конкретными адресами:
- `@Index` parity/UUID/inherited columns/delete traits: entity §§Id/Index/Composition + changelog §§Types/Index/Parent ordering. Router велит читать оба.
- CREATE/MODIFY и dialog view policy: role §§TOP RULE/Composition/Self-check/Steps/Forbidden + list/detail/composition. Тот же смысл повторяется и внутри role.
- “Compile does not check XML”, verify symbol → IDE → test: router + static + bootrun + fetch + DTO + fragment + tests. Много текста объясняет проверку проверки вместо feature facts.
- `save()` result/reload/auth: service + static + background + tests; Aura/Lumo/token/browser material — style + migration. Последняя пара может быть оправдана независимыми manual recipes: не загружать обе на CSS правку.
- Полные Java/XML skeletons и field-type/SQL-type tables полезны новичку/слабой модели, но обычно малополезны Cursor, когда рабочий пример уже есть в том же module. “Неизвестно модели” здесь не измерялось.

## 6. Что действительно оставить

1. **Metadata conventions:** Jmix-managed construction/collections, inherited id/type, required reference metadata, EnumClass field/DDL chain. Это не просто “аннотируй Entity”.
2. **FlowUI wiring:** enum/reference component distinction; itemsQuery nested query/search format; fragment facets/provided ids; parent DataContext vs immediate independent dialog save. Последнее прямо влияет на потерю изменений при Cancel.
3. **Effective security:** UI login, dialog view vs menu item, additive policies, JPQL root vs predicate nested; тест как реальный restricted user. Исправить per-role CREATE⇒MODIFY dogma.
4. **Event boundaries:** Saving/Changed/delete changes snapshots, database cascade без child event, authentication на background entry. Исправить irreversible cleanup порядок, не слепо переносить workaround.
5. **Testing cookbook по запросу:** UiTest initial/system user vs реальный user, inactive tab disables click/validation, dialog/fragment lookup helpers, shared DB и stale-version teardown. Это существенный практический материал, но он не нужен в каждом prompt.
6. **Migrations/localization/themes:** reachable add-on changelogs, bundle groups/locale deps, retained Lumo при upgrade, Aura entrypoints/utilities. Специфические recipes хранить отдельно; “compiler не видит XML/CSS” достаточно сказать один раз.

Таким образом, ценность не нулевая, но **в компактном always-relevant наборе — gotchas, а не scaffolding и не тотальный QA ceremony**. Отсутствие нового generation recipe не равно отсутствию полезной framework детали.

## 7. Рекомендуемый минимальный комплект и Navigator

- [Черновик `jmix-agent-rules.mdc`](jmix-agent-rules.mdc): **5 340 chars ≈1 335 tokens по chars/4**, ниже лимита ~1.5–2k. Реальное количество зависит от tokenizer; русский текст может отличаться от этой эвристики. Это самостоятельная выжимка, не автоустановленный skill. `alwaysApply:false`, Jmix file globs; файл лежит в `docs/`, **не** установлен в `.cursor/rules` и не меняет AGENTS.
- Общая policy: risk→changed batch→targeted checks→один integration checkpoint. Явно отменены blanket clean/full-suite, no-daemon, per-symbol remote preflight, full-locale reread и ownerless cleanup. Подробные test/fragment/theme recipes — открыть только по соответствующей задаче; не подключать bootrun/static/router как authority.
- Navigator должен дать **факты вместо ещё одного учебника**: owner/module/context, existing examples, generated/unresolved, точные edges/ranges, changed-key/schema checks, effective-policy evidence. Diagnostics/read-only MCP сообщают конкретные gaps; skills/doc MCP объясняют правильный framework API. Статический graph не подменяет compiler, actual DB migration и runtime security/UI.
- Navigator может ship/reference этот компактный policy template и отдельно генерировать project map по модели с preview, без overwrite user edits; не копировать 23 upstream bodies в `.cursor/rules`. Любой export сохраняет `.cursorignore`/profile-aware masking из DESIGN §9.6, без нового blanket deny для local/dev. Для bundling чужих исходников license уточнить: в проверенном root upstream LICENSE отсутствует; ссылки/свой policy не выдавать за официальный Jmix pack.
- Проверка пользы — небольшое A/B на одинаковых задачах/fixtures: Cursor baseline vs minimal rules vs full pack, одинаковая модель; считать correctness, tool invocations, loaded chars/tokens, verification wall time и ненужные изменения. Пока таких измерений нет, обещание productivity gain неподтверждено. Upstream уже [обсуждает linting][forum]: Navigator не должен позиционировать prompt checklist как уникальное изобретение.

**Изменены только этот обзор и draft rules. DESIGN.md/BEST-PRACTICES.md не переписывались. Команды из toolkit не исполнялись, сообщения/issues/PR не отправлялись.**

## Проверенные внешние основания

[dlc]: https://docs.jmix.io/jmix/3.0/flow-ui/facets/dataLoadCoordinator.html
[messages]: https://docs.jmix.io/jmix/3.0/localization/message-bundles.html
[release]: https://docs.jmix.io/jmix/whats-new/release-3.0.html
[fetch]: https://docs.jmix.io/jmix/3.0/data-access/fetching.html
[entity-log]: https://docs.jmix.io/jmix/3.0/audit/entity-log.html
[soft-delete]: https://docs.jmix.io/jmix/3.0/data-model/soft-deletion.html
[checksums]: https://docs.liquibase.com/reference-guide/changelog-attributes/validchecksum
[xml]: https://www.w3.org/TR/xml/#sec-prolog-dtd
[spring-tx]: https://docs.spring.io/spring-framework/reference/testing/testcontext-framework/tx.html
[forum]: https://forum.jmix.io/t/expose-liquibase-generation-as-a-gradle-task-or-mcp-tool/7728
'''
# Fix table typography only in numerical column; do not mutate prose commas.
text=text.replace('\u202f','\u202f')
rules_chars=len(Path('/workspace/jmix-navigator/docs/jmix-agent-rules.mdc').read_text())
text=text.replace('5 340 chars ≈1 335 tokens', format(rules_chars, ',').replace(',', ' ')+' chars ≈'+format(round(rules_chars/4), ',').replace(',', ' ')+' tokens')
p=Path('/workspace/jmix-navigator/docs/JMIX-SKILLS-REVIEW.md');p.write_text(text)
Path('/workspace/jmix-skill-quotes.json').write_text(json.dumps(quotes,ensure_ascii=False,indent=2))
print('Review:',len(text.splitlines()),'lines',len(text),'chars',p.stat().st_size,'bytes. Verified',len(quotes),'literal fragments.')
