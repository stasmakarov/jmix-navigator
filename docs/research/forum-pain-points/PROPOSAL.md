# Скиллы для Jmix по форумам поддержки — предложение

Срез 08.12.2026 (MSK). Источники: [forum.jmix.io](https://forum.jmix.io) (EN, Support) и [forum.jmix.ru](https://forum.jmix.ru) (RU, «Вопросы и проблемы»), публичный JSON Discourse.

## Метод и ограничения

- Собраны списки тем за период с 01.12.2023: 2522 темы (EN 1971, RU 551). Скрипты: `collect.py`, `build_csv.py`, `clusters.py`; сырой JSON в `raw/`; результат в `topics.csv`.
- **Исключено 383 темы** (EN 269, RU 114): Jmix 1.x / CUBA / Vaadin 8 (по тегу `jmix-v1` и упоминаниям в тексте). В анализе **2139 тем** (EN 1702, RU 437).
- Мажорная версия Jmix определена только у части тем (2.x: 950, 3.x: 25, у остальных 1164 версия не указана). Форумы почти целиком про 2.x; по 3.x данных мало.
- Полный текст (первые 20 постов, принятый ответ) загружен для **1161 темы** с наибольшими просмотрами (примерно от 500 просмотров и выше). Остальные — только заголовок, теги, просмотры, статус решения. Сбор остановлен по просьбе сократить объём.
- **Кластеры — по ключевым словам**, а не ручная разметка: числа приблизительные, возможны ошибки в границах (например, тег `studio` затягивает темы в кластер Studio/IDE). Ссылки в таблице — топ по просмотрам внутри кластера, они не проверялись чтением. Ссылки в разделе скиллов я читал.
- Сигналы: просмотры, число ответов, решено ли (принятый ответ). Решено 32% тем. Лайки на форуме почти не ставят, как сигнал не использованы.
- Около 17% тем с ответом сотрудников Haulmont (159 из 917) закончились багом или issue в трекере: это не «ошибка пользователя», в скиллы такие случаи как правила не берём.

## Кластеры (выведены по данным, по сумме просмотров)

| Кластер | Тем | Просмотров | Решено | Топ-3 по просмотрам |
|---|---:|---:|---:|---|
| Studio/IDE/Gradle/лицензии | 234 | 169,693 | 33% | [en4778](https://forum.jmix.io/t/4778), [ru1976](https://forum.jmix.ru/t/1976), [en4773](https://forum.jmix.io/t/4773) |
| DataGrid, фильтры, пагинация | 268 | 134,514 | 30% | [en4073](https://forum.jmix.io/t/4073), [en4239](https://forum.jmix.io/t/4239), [en4245](https://forum.jmix.io/t/4245) |
| Поля, пикеры, формы, валидация | 171 | 95,281 | 36% | [en4661](https://forum.jmix.io/t/4661), [en6710](https://forum.jmix.io/t/6710), [en6046](https://forum.jmix.io/t/6046) |
| Сущности, типы данных, enum/JSONB | 154 | 94,139 | 37% | [en4650](https://forum.jmix.io/t/4650), [en4233](https://forum.jmix.io/t/4233), [en4328](https://forum.jmix.io/t/4328) |
| Обновления/миграции версий | 105 | 79,860 | 34% | [en4151](https://forum.jmix.io/t/4151), [en4920](https://forum.jmix.io/t/4920), [en4691](https://forum.jmix.io/t/4691) |
| Reports | 112 | 75,645 | 19% | [en4596](https://forum.jmix.io/t/4596), [en6531](https://forum.jmix.io/t/6531), [en5104](https://forum.jmix.io/t/5104) |
| Аутентификация/SSO/сессии | 124 | 74,394 | 33% | [en4925](https://forum.jmix.io/t/4925), [en5386](https://forum.jmix.io/t/5386), [en5339](https://forum.jmix.io/t/5339) |
| Навигация, меню, диалоги, роутинг | 132 | 71,804 | 38% | [en5149](https://forum.jmix.io/t/5149), [en4107](https://forum.jmix.io/t/4107), [en5239](https://forum.jmix.io/t/5239) |
| Доступ к данным, JPQL, транзакции | 124 | 70,445 | 25% | [en4133](https://forum.jmix.io/t/4133), [en5690](https://forum.jmix.io/t/5690), [en4507](https://forum.jmix.io/t/4507) |
| Add-on UI (charts/maps/kanban/…) | 74 | 65,482 | 24% | [en5241](https://forum.jmix.io/t/5241), [en5571](https://forum.jmix.io/t/5571), [en5546](https://forum.jmix.io/t/5546) |
| REST API / OAuth | 85 | 64,854 | 28% | [en4830](https://forum.jmix.io/t/4830), [en5007](https://forum.jmix.io/t/5007), [en4761](https://forum.jmix.io/t/4761) |
| Деплой/ops/логи | 73 | 49,391 | 24% | [en6084](https://forum.jmix.io/t/6084), [en5461](https://forum.jmix.io/t/5461), [en5258](https://forum.jmix.io/t/5258) |
| Quartz/фон | 54 | 48,629 | 25% | [en4274](https://forum.jmix.io/t/4274), [en4292](https://forum.jmix.io/t/4292), [en5037](https://forum.jmix.io/t/5037) |
| Роли/row-level | 58 | 38,667 | 24% | [en4178](https://forum.jmix.io/t/4178), [en4538](https://forum.jmix.io/t/4538), [en4453](https://forum.jmix.io/t/4453) |
| Liquibase/схема | 50 | 33,913 | 36% | [en5236](https://forum.jmix.io/t/5236), [en7084](https://forum.jmix.io/t/7084), [en4613](https://forum.jmix.io/t/4613) |
| Прочее | 61 | 31,115 | 27% | [en4102](https://forum.jmix.io/t/4102), [en4982](https://forum.jmix.io/t/4982), [en4569](https://forum.jmix.io/t/4569) |
| BPM | 39 | 28,060 | 38% | [en4325](https://forum.jmix.io/t/4325), [ru1621](https://forum.jmix.ru/t/1621), [en4454](https://forum.jmix.io/t/4454) |
| Файлы/email | 33 | 27,942 | 42% | [en4069](https://forum.jmix.io/t/4069), [en5212](https://forum.jmix.io/t/5212), [en5147](https://forum.jmix.io/t/5147) |
| Frontend-сборка (Vite/pnpm/PWA) | 37 | 27,813 | 32% | [en6232](https://forum.jmix.io/t/6232), [en4511](https://forum.jmix.io/t/4511), [ru1703](https://forum.jmix.ru/t/1703) |
| CSS/тема/лэйаут | 42 | 23,326 | 40% | [en4296](https://forum.jmix.io/t/4296), [en4293](https://forum.jmix.io/t/4293), [en5157](https://forum.jmix.io/t/5157) |
| Multitenancy/несколько БД | 24 | 21,897 | 33% | [en4669](https://forum.jmix.io/t/4669), [en4119](https://forum.jmix.io/t/4119), [en4455](https://forum.jmix.io/t/4455) |
| Add-on/@Replace/композит | 31 | 16,759 | 19% | [en6705](https://forum.jmix.io/t/6705), [en5217](https://forum.jmix.io/t/5217), [en6473](https://forum.jmix.io/t/6473) |
| Фрагменты/кастом-компоненты | 32 | 15,707 | 34% | [en5075](https://forum.jmix.io/t/5075), [ru2011](https://forum.jmix.ru/t/2011), [en4471](https://forum.jmix.io/t/4471) |
| Тесты | 12 | 7,552 | 25% | [en7133](https://forum.jmix.io/t/7133), [ru1697](https://forum.jmix.ru/t/1697), [en5582](https://forum.jmix.io/t/5582) |
| i18n/форматы | 10 | 5,389 | 50% | [en5532](https://forum.jmix.io/t/5532), [ru1717](https://forum.jmix.ru/t/1717), [en4063](https://forum.jmix.io/t/4063) |

Что видно:
- Самый большой хвост — UI «как сделать» (DataGrid, фильтры, поля): ~600 тем, ответ почти всегда в документации/UI Samples. Для агента ценность низкая, и официальный Agent Toolkit частично это покрывает.
- Дороже всего стоят «системные» темы: безопасность/цепочки Spring Security, сессии, обновления, сборка фронтенда, доступ к данным за пределами возможностей JPQL DataManager, add-on и composite. Решённость по ним ниже средней (19–28%), а причины повторяются.

## Overlap: что уже есть

- Haulmont **публикует** официальные навыки: [jmix-framework/jmix-agent-toolkit](https://github.com/jmix-framework/jmix-agent-toolkit) (ветки v1, v2, v3; v3 обновлена 07.12.2026), описание — [docs.jmix.io/jmix/agent-setup.html](https://docs.jmix.io/jmix/agent-setup.html). Устанавливается `npx skills add https://github.com/jmix-framework/jmix-agent-toolkit/tree/v3`, Cursor читает `.agents/skills` и `AGENTS.md`.
- В v3 24 навыка, почти все «создай X»: entity, enum, liquibase, list/detail view, fragment, resource role, service, test, fetch plan, i18n, entity listener, background code, DTO, observability, style/aura, verify-api-symbol, gates. Я смотрел только названия, описания и поиск по тексту, не читал каждый навык.
- Не покрыто (по заголовкам и поиску): цепочки Spring Security, расширение view/entity add-on'ов, composite/add-on модули (кроме `DefaultMainViewParent` и подключения changelog'ов add-on'ов), сборка фронтенда, REST/OAuth, Reports, BPM, multitenancy, деплой, обновления 2.x→3.x (кроме темы Aura).
- Ранее разобранные Amplicode spring-skills для Jmix не годятся (решение «drop» из прошлого аудита). Других Jmix-навыков в `/workspace/vendor-skills-review` нет.
- Поэтому предложения ниже — **«грабли и диагностика»**, а не генерация. Это дополнение к официальному набору, а не замена. Пересечения по каждому скиллу отмечены.

## Предложения (по убыванию ценности)

«Навигатор» = факты может дать статический граф / MCP (DESIGN §4.2 и т. д.).

| # | Скилл | Триггер (одной строкой) | Что учит | Доказательства | Overlap | Навигатор |
|---|---|---|---|---|---|---|
| 1 | `jmix-extend-addon-views-entities` | Нужно изменить view, сущность или бин из add-on / фреймворка | Подкласс view должен держать **тот же `@ViewController` id**, свой `@Route` и `ext-*.xml`; `@ReplaceEntity` для сущностей; расширение сущности без него ломает унаследованный view ([ru1692](https://forum.jmix.ru/t/1692)); бины переопределяются подклассом + `@Primary`, не по имени; проверять, какой view/бин реально победил | [en5217](https://forum.jmix.io/t/5217), [en5622](https://forum.jmix.io/t/5622), [ru1692](https://forum.jmix.ru/t/1692), [en4093](https://forum.jmix.io/t/4093), [en4528](https://forum.jmix.io/t/4528) | нет в toolkit; частично в доках | **Да**: `overridesView`, `replacesEntity`, «какой view побеждает» |
| 2 | `jmix-spring-security-chains` | Анонимный доступ, свои эндпоинты/контроллеры, CSRF, 403 при сессиях | `SecurityFilterChain` + `@Order(JmixSecurityFilterChainOrder.FLOWUI - 10)`; анонимные view/ресурсы; CSRF для `/VAADIN/push` (сброс сессий в проде); анонимные URL для REST/resource server — `jmix.resource-server.*-url-patterns` в доках 2.8+ (в теме 2.3 — `jmix.rest.anonymous-url-patterns`, обрабатывает Authorization Server), версию свойства сверять с доками; две цепочки с одним matcher не складываются | [en4925](https://forum.jmix.io/t/4925), [en4691](https://forum.jmix.io/t/4691) / [ru1704](https://forum.jmix.ru/t/1704), [en4635](https://forum.jmix.io/t/4635), [en4968](https://forum.jmix.io/t/4968), [en5248](https://forum.jmix.io/t/5248), [en6799](https://forum.jmix.io/t/6799) | toolkit покрывает только роли | Частично: перечень `SecurityFilterChain`-бинов и их порядка |
| 3 | `jmix-composite-addon-modules` | Работа в composite build или в add-on-модуле | Конфиги add-on'а (`module.properties`) и что реально подхватывается основным приложением; `@DialogMode`/ресурсы/JS в add-on; разные версии Jmix в подпроектах ломают Liquibase; дубли сущностей; additional store в add-on'е; нет hot deploy | [en6473](https://forum.jmix.io/t/6473), [en5044](https://forum.jmix.io/t/5044), [en4150](https://forum.jmix.io/t/4150), [en6705](https://forum.jmix.io/t/6705), [en4558](https://forum.jmix.io/t/4558), [en6651](https://forum.jmix.io/t/6651) | toolkit знает composite только для gradle-задач и `DefaultMainViewParent` | **Да**: карта модулей, BOM-несовпадения, дубли сущностей (фаза 3a) |
| 4 | `jmix-datamanager-jpql-limits` | JPQL/SQL-запрос через DataManager, хранимая процедура, truncate, `select new` | В DataManager нет конструкторных выражений и native SQL — для них `EntityManager` + `@Transactional` или JdbcTemplate; тип в `load()` должен совпадать с запросом; `DataContext.remove` перед `save`; `unfetched attribute` и `@DependsOnProperties` для `@InstanceName` | [en5348](https://forum.jmix.io/t/5348), [en4539](https://forum.jmix.io/t/4539), [en5690](https://forum.jmix.io/t/5690), [ru1827](https://forum.jmix.ru/t/1827), [en4860](https://forum.jmix.io/t/4860), [ru1560](https://forum.jmix.ru/t/1560) | fetch plan есть в toolkit; границы JPQL — нет | Нет |
| 5 | `jmix-db-types-enum-jsonb` | Enum в PostgreSQL, JSON/JSONB/массивы, `@Convert`, свой тип атрибута | Jmix живёт по правилам JPA: DB-специфичные типы почти не поддержаны; PG-enum решается `stringtype=unspecified`; свой тип — реализовать `Datatype`, иначе его считают сущностью; ключи локализации enum | [en4773](https://forum.jmix.io/t/4773), [en4778](https://forum.jmix.io/t/4778), [en4933](https://forum.jmix.io/t/4933), [en6561](https://forum.jmix.io/t/6561) | `jmix-create-enum`/`create-entity` частично | Нет |
| 6 | `jmix-frontend-build-troubleshoot` | Vite/pnpm/`vaadinBuildFrontend` падает, бесконечная «Building front-end bundle», PWA, закрытая сеть | Порядок диагностики: `vaadinClean`, `vaadin.pnpm.enable=false`, версия Node, `org.gradle.jvmargs`, `vaadin.copilot.enable=false`, пересборка dev-bundle после апгрейда, плагин Gradle в закрытой сети | [en4511](https://forum.jmix.io/t/4511), [en6232](https://forum.jmix.io/t/6232), [ru1703](https://forum.jmix.ru/t/1703), [en6667](https://forum.jmix.io/t/6667), [en4265](https://forum.jmix.io/t/4265), [ru1556](https://forum.jmix.ru/t/1556) | частично в доках Vaadin; в toolkit нет | Нет |
| 7 | `jmix-upgrade-playbook` | Подъём версии Jmix внутри 2.x и 2.x → 3.x | Чек-лист: Gradle wrapper во **всех** подпроектах, `vaadinClean`, BOM один на весь composite, совместимость Studio/IDE, утечки/регрессии по release notes; Spring Boot 4 / Vaadin 25 | [en6371](https://forum.jmix.io/t/6371), [en6799](https://forum.jmix.io/t/6799), [en6667](https://forum.jmix.io/t/6667), [en4265](https://forum.jmix.io/t/4265), [en5780](https://forum.jmix.io/t/5780) | в toolkit только Aura; Studio делает часть сам | Частично: версии BOM по модулям |
| 8 | `jmix-quartz-and-background-jobs` | Quartz-задача, cron, параллельный запуск, add-on со своей БД | cron в формате Quartz (`?` в день недели); `@DisallowConcurrentExecution` работает на один JobDetail, не на класс; статус «Paused» во время выполнения — известный дефект; Quartz при additional store | [en4274](https://forum.jmix.io/t/4274), [en4292](https://forum.jmix.io/t/4292), [en5037](https://forum.jmix.io/t/5037), [en6705](https://forum.jmix.io/t/6705) | `jmix-run-background-code` (про пользователя) — не дублировать, ссылаться | Нет |
| 9 | `jmix-oidc-keycloak-session-logout` | Keycloak/OIDC/LDAP, редирект после logout, сессии, таймауты | `vaadin.closeIdleSession`, `server.servlet.session.timeout`; `authorization_request_not_found` после logout (известный issue + обход); пользователи OIDC в экране сессий | [en4151](https://forum.jmix.io/t/4151), [ru1631](https://forum.jmix.ru/t/1631), [en5386](https://forum.jmix.io/t/5386), [en4174](https://forum.jmix.io/t/4174) | частично в доках; пересекается с №2 | Нет |
| 10 | `jmix-rest-api-oauth` | REST API, Authorization Server, свои REST-сервисы, токены | Что даёт Authorization Server vs OIDC resource server; динамические redirect-URI через `RegisteredClientRepository`; конфиг `rest-services.xml` из add-on'а; эндпоинты Flowable/BPM не видны из-за servlet path | [en4830](https://forum.jmix.io/t/4830), [ru1726](https://forum.jmix.ru/t/1726), [en4325](https://forum.jmix.io/t/4325) / [ru1621](https://forum.jmix.ru/t/1621), [en6473](https://forum.jmix.io/t/6473) | в доках есть, но разрозненно | Нет |
| 11 | `jmix-multitenancy-multi-datastore` | Несколько БД, additional store, multitenancy | Какой store у какой сущности (`@Store`), транзакции на additional store (`@Transactional` + имя менеджера), мультибазовый multitenancy-пример, поддомены → tenant | [en4669](https://forum.jmix.io/t/4669), [en4119](https://forum.jmix.io/t/4119), [en4284](https://forum.jmix.io/t/4284), [en5956](https://forum.jmix.io/t/5956) | в toolkit только упоминание non-default store | **Да**: карта «сущность → store» |
| 12 | `jmix-deploy-prod-checklist` | Выкладка на сервер/Docker/Tomcat | Права на `.jmix/temp` и upload; iframe и cookie (X-Frame-Options, SameSite); версия Tomcat/Boot; память сборки; production-mode | [en6046](https://forum.jmix.io/t/6046), [en4069](https://forum.jmix.io/t/4069), [en6084](https://forum.jmix.io/t/6084), [en6232](https://forum.jmix.io/t/6232) | в основном доки | Нет |

Не предлагаем скиллами (нечему учить агента или это баги): чисто Studio-вопросы (плагин, лицензии, HTTP 451 для JetBrains Marketplace — [ru1976](https://forum.jmix.ru/t/1976)), «как сделать» по DataGrid/полям/стилям, Reports (19% решено, много багов шаблонов DOCX — [en6531](https://forum.jmix.io/t/6531)), BPM, add-on'ы Superset/Charts/Maps.

## Поправки после сверки с документацией (08.12.2026)

- Переопределение бинов в доках Jmix — подкласс + `@Primary` (при уже существующем `@Primary` — `jmix.core.exclude-beans`), а не `@Replace`. Исправлено в строке №1.
- Пакет `@ReplaceEntity` — `io.jmix.core.entity.annotation`. Сверено по API 3.0.
- Сброс сессий на `/VAADIN/push` в 2.2.x — баг Vaadin ([vaadin/flow#19075](https://github.com/vaadin/flow/issues/19075)); обход из темы применять только если в логе 403 по этому пути.

## Что писать первым (топ-3)

1. **№1 `jmix-extend-addon-views-entities`** — нет в toolkit, ровно то, на чём спотыкаются в add-on/composite, и самый прямой мост к графу навигатора (DESIGN §4.2).
2. **№2 `jmix-spring-security-chains`** — самые просматриваемые и тяжёлые темы (сессии, анонимный доступ, 403), нет в toolkit.
3. **№4 `jmix-datamanager-jpql-limits`** — повторяющиеся ошибки агентов и людей (JPQL/DataManager), дополняет toolkit. Либо №3 `jmix-composite-addon-modules`, если приоритет — навигатор и ваши multi-module проекты.

## Файлы

- `topics.csv` — 2522 темы: язык, id, URL, заголовок, категория, теги, просмотры, ответы, лайки, дата, решено, версия, кластер, исключено (причина), фрагмент OP и принятого ответа.
- `collect.py`, `build_csv.py`, `clusters.py` — сбор и разбор (см. README). Сырой кэш JSON в репозиторий не входит.
- Готовые скиллы №1–№3: `skills/` в корне репозитория.
