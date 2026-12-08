# Отчёт: сверка трёх скиллов с исходниками Jmix

Скиллы из коммита `b24f2e1` (Mac, `~/IdeaProjects/jmix-navigator`): `skills/jmix-extend-addon-views-entities`, `skills/jmix-spring-security-chains`, `skills/jmix-composite-addon-modules`. Сами SKILL.md не менялись.

## Проверенные ref

| ref | тег | commit |
|---|---|---|
| 2.x | v2.8.7 (последний релиз 2.x) | `9247ab7a2976189d54fb12eedbc92ef9f5129c6a` |
| 3.0 | v3.0.3 (последний 3.0.x; есть и 3.1.1, он вне задачи) | `258a2da9fea93dcc2d4d0a75cb4f9516805d3068` |

## Итог

- Извлечено 99 идентификаторов: **72 ok** (есть в обоих ref), **0 version-only**, **0 MISSING среди Jmix-идентификаторов**, 18 external (Spring/Vaadin/JPA/Gradle), 9 ignored (примеры из доков, классы шаблонов приложения, имена скиллов toolkit).
- Код выхода скрипта: 0.
- Все MISSING, которые скрипт показывал на промежуточных прогонах, оказались ложными срабатываниями извлечения (обрезанные пакеты из FQN, домены из ссылок, `*RequestMatcherProvider`, голые `CUSTOM`-константы без владельца). Исправлено в извлечении или в списках `EXTERNAL`/`IGNORE`.
- **Одна содержательная проблема** найдена вручную, скрипт её не видит (он проверяет имена, не смысл). Ниже.

## Ручной разбор

| # | Скилл | Утверждение | Что в исходниках | Вердикт | Предлагаемая правка |
|---|---|---|---|---|---|
| 1 | `jmix-composite-addon-modules` §2 | «`rest-services.xml`, зарегистрированный add-on'ом через `module.properties`, игнорируется REST add-on'ом» | `RestServicesConfiguration.loadConfig()` в обоих ref читает `jmixModules.getPropertyValues("jmix.rest.services-config")`, т.е. значения всех модулей. Issue #4417 (Jmix 2.5.1) закрыт 29.05.2025. | Устарело: верно для 2.4–2.5.1, исправлено позже. | Переформулировать: «в Jmix 2.4–2.5.1 конфиг читался только из модуля приложения (issue #4417); в 2.8.7 и 3.0.3 читаются все модули». Общее правило про `Environment` против `JmixModules` оставить. |
| 2 | `jmix-spring-security-chains` §1 | анонимные URL REST: в доках 2.8+ `jmix.resource-server.*-url-patterns`, в теме 2.3 — `jmix.rest.anonymous-url-patterns` | Оба ключа есть в обоих ref: `jmix.rest.anonymous-url-patterns` читается `jmix-rest/.../CustomRestAuthorizedUrlsProvider` через `JmixModules`; `jmix.resource-server.*` — модуль `security-resource-server`. | Не ошибка, но не сказано, к чему относится каждый ключ. | Уточнить: `jmix.rest.*` — generic REST API add-on, `jmix.resource-server.*` — resource server для Authorization Server/OIDC. |
| 3 | `jmix-spring-security-chains` | `DatabaseUserRepository#initAnonymousUser` | Класс есть только в `jmix-templates` (шаблон проекта) и в примере `restds`; это класс приложения, не фреймворка. | Не ошибка. | Можно пометить «класс из шаблона проекта». |
| 4 | `jmix-extend-addon-views-entities` | `@InstanceName` у заменённой сущности | Тема en4093 не решена. | Без изменений, в скилле уже помечено «проверить тестом». | — |

Прочее сверено вручную и совпадает: `JmixSecurityFilterChainOrder.CUSTOM/FLOWUI/CORE_SECURITY/STANDARD_SECURITY` и префиксы `OIDC_*`, `AUTHSERVER_*`, `LDAP*`, `WEBDAV_*`; `ExtendedEntities#getOriginalClass/getEffectiveClass/…`; `UiProperties#getMainViewId`; `JmixModules#getPropertyValues`; `jmix.core.exclude-beans`; `jmix.oidc.use-default-jwt-configuration`; `jmix.authserver.use-default-resource-server-configuration`; `ui.loginToUi`; `MessageBundle#setMessageGroup`; namespace `http://jmix.io/schema/flowui/view-ext` и `ext:index`; пакет `io.jmix.securityresourceserver.requestmatcher.urlprovider`; стартеры `jmix-core-starter`, `jmix-eclipselink-starter`.

## Полная таблица скрипта (Jmix-идентификаторы)

| identifier | kind | skill | 2.x | 3.0 | where found | status |
|---|---|---|---|---|---|---|
| `JmixModule.id` | ann-attr | composite-addon-modules | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/annotation/JmixModule.java` | ok |
| `DialogMode` | annotation | composite-addon-modules | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/view/DialogMode.java` | ok |
| `InstanceName` | annotation | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/metamodel/annotation/InstanceName.java` | ok |
| `JmixEntity` | annotation | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/metamodel/annotation/JmixEntity.java` | ok |
| `JmixModule` | annotation | composite-addon-modules | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/annotation/JmixModule.java` | ok |
| `ReplaceEntity` | annotation | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/entity/annotation/ReplaceEntity.java` | ok |
| `ResourceRole` | annotation | spring-security-chains | yes | yes | `jmix-security/security/src/main/java/io/jmix/security/role/annotation/ResourceRole.java` | ok |
| `RestMethod` | annotation | composite-addon-modules | yes | yes | `jmix-rest/rest/src/main/java/io/jmix/rest/annotation/RestMethod.java` | ok |
| `RestService` | annotation | composite-addon-modules, spring-security-chains | yes | yes | `jmix-rest/rest/src/main/java/io/jmix/rest/annotation/RestService.java` | ok |
| `SpecificPolicy` | annotation | spring-security-chains | yes | yes | `jmix-security/security/src/main/java/io/jmix/security/role/annotation/SpecificPolicy.java` | ok |
| `Store` | annotation | composite-addon-modules | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/metamodel/annotation/Store.java` | ok |
| `UiTest` | annotation | extend-addon-views-entities, spring-security-chains | yes | yes | `jmix-flowui/flowui-test-assist/src/main/java/io/jmix/flowui/testassist/UiTest.java` | ok |
| `ViewController` | annotation | extend-addon-views-entities | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/view/ViewController.java` | ok |
| `ViewDescriptor` | annotation | extend-addon-views-entities | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/view/ViewDescriptor.java` | ok |
| `ViewPolicy` | annotation | spring-security-chains | yes | yes | `jmix-security/security-flowui/src/main/java/io/jmix/securityflowui/role/annotation/ViewPolicy.java` | ok |
| `jmix-core-starter` | artifact | composite-addon-modules | yes | yes | `jmix-core/core-starter/core-starter.gradle` | ok |
| `jmix-eclipselink-starter` | artifact | composite-addon-modules | yes | yes | `jmix-data/eclipselink-starter/eclipselink-starter.gradle` | ok |
| `JmixSecurityFilterChainOrder.CORE_SECURITY` | const | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `JmixSecurityFilterChainOrder.CUSTOM` | const | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `JmixSecurityFilterChainOrder.FLOWUI` | const | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `JmixSecurityFilterChainOrder.STANDARD_SECURITY` | const | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `io.jmix.core.AccessLogger` | fqn | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/AccessLogger.java` | ok |
| `io.jmix.core.entity.annotation.ReplaceEntity` | fqn | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/entity/annotation/ReplaceEntity.java` | ok |
| `io.jmix.core.impl.InstanceNameProviderImpl` | fqn | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/impl/InstanceNameProviderImpl.java` | ok |
| `io.jmix.core.JmixModulesProcessor` | fqn | composite-addon-modules | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixModulesProcessor.java` | ok |
| `DatabaseUserRepository#initAnonymousUser` | member | spring-security-chains | yes | yes | `jmix-templates/content/project/application/src/main/java/${project_rootPath}/security/DatabaseUserRepository.java` | ok |
| `ExtendedEntities#getEffectiveClass` | member | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/ExtendedEntities.java` | ok |
| `ExtendedEntities#getEffectiveMetaClass` | member | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/ExtendedEntities.java` | ok |
| `ExtendedEntities#getExtendedClass` | member | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/ExtendedEntities.java` | ok |
| `ExtendedEntities#getOriginalClass` | member | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/ExtendedEntities.java` | ok |
| `ExtendedEntities#getOriginalMetaClass` | member | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/ExtendedEntities.java` | ok |
| `JmixModules#getPropertyValues` | member | composite-addon-modules | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixModules.java` | ok |
| `UiProperties#getMainViewId` | member | composite-addon-modules | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/UiProperties.java` | ok |
| `io.jmix.core` | package | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixModulesAwareBeanSelector.java` | ok |
| `io.jmix.core.entity` | package | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/entity/EntitySystemAccess.java` | ok |
| `io.jmix.securityresourceserver.requestmatcher.urlprovider` | package | spring-security-chains | yes | yes | `jmix-security/security-resource-server/src/main/java/io/jmix/securityresourceserver/requestmatcher/urlprovider/package-info.java` | ok |
| `jmix.authserver.use-default-resource-server-configuration` | property | spring-security-chains | yes | yes | `jmix-authserver/authserver-starter/src/main/java/io/jmix/autoconfigure/authserver/AuthServerAutoConfiguration.java` | ok |
| `jmix.core.exclude-beans` | property | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/BeanExclusionProcessor.java` | ok |
| `jmix.oidc.use-default-jwt-configuration` | property | spring-security-chains | yes | yes | `jmix-oidc/oidc-starter/src/main/java/io/jmix/autoconfigure/oidc/OidcAutoConfiguration.java` | ok |
| `jmix.resource-server.anonymous-url-patterns` | property | spring-security-chains | yes | yes | `jmix-security/security-resource-server/src/main/java/io/jmix/securityresourceserver/requestmatcher/urlprovider/impl/AppPropertiesUrlPatternsProvider.java` | ok |
| `jmix.resource-server.authenticated-url-patterns` | property | spring-security-chains | yes | yes | `jmix-security/security-resource-server/src/main/java/io/jmix/securityresourceserver/requestmatcher/urlprovider/impl/AppPropertiesUrlPatternsProvider.java` | ok |
| `jmix.rest.anonymous-url-patterns` | property | spring-security-chains | yes | yes | `jmix-rest/rest/src/main/java/io/jmix/rest/security/impl/CustomRestAuthorizedUrlsProvider.java` | ok |
| `jmix.ui.menu-config` | property | composite-addon-modules | yes | yes | `jmix-audit/audit-flowui/src/main/resources/io/jmix/auditflowui/module.properties` | ok |
| `module.properties` | resource-file | composite-addon-modules | yes | yes | `jmix-saml/saml/src/main/resources/io/jmix/saml/module.properties` | ok |
| `rest-services.xml` | resource-file | composite-addon-modules | yes | yes | `jmix-rest/sample-rest/src/test/resources/test_support/rest-services.xml (test/template only)` | ok |
| `AccessLogger` | type | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/AccessLogger.java` | ok |
| `AnonymousUrlPatternsProvider` | type | spring-security-chains | yes | yes | `jmix-security/security-resource-server/src/main/java/io/jmix/securityresourceserver/requestmatcher/urlprovider/AnonymousUrlPatternsProvider.java` | ok |
| `AuthenticatedUrlPatternsProvider` | type | spring-security-chains | yes | yes | `jmix-security/security-resource-server/src/main/java/io/jmix/securityresourceserver/requestmatcher/urlprovider/AuthenticatedUrlPatternsProvider.java` | ok |
| `DataManager` | type | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/DataManager.java` | ok |
| `DefaultMainViewParent` | type | composite-addon-modules, extend-addon-views-entities | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/view/DefaultMainViewParent.java` | ok |
| `EclipselinkConfiguration` | type | composite-addon-modules | yes | yes | `jmix-data/eclipselink/src/main/java/io/jmix/eclipselink/EclipselinkConfiguration.java` | ok |
| `ExtendedEntities` | type | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/ExtendedEntities.java` | ok |
| `FlowuiConfiguration` | type | composite-addon-modules | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/FlowuiConfiguration.java` | ok |
| `InstanceNameProviderImpl` | type | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/impl/InstanceNameProviderImpl.java` | ok |
| `JmixHttpSecurityUtils` | type | spring-security-chains | yes | yes | `jmix-security/security/src/main/java/io/jmix/security/util/JmixHttpSecurityUtils.java` | ok |
| `JmixModules` | type | composite-addon-modules | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixModules.java` | ok |
| `JmixModulesAwareBeanSelector` | type | extend-addon-views-entities | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixModulesAwareBeanSelector.java` | ok |
| `JmixModulesProcessor` | type | composite-addon-modules | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixModulesProcessor.java` | ok |
| `JmixSecurityFilterChainOrder` | type | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `MessageBundle` | type | extend-addon-views-entities | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/view/MessageBundle.java` | ok |
| `ReportRunView` | type | extend-addon-views-entities | yes | yes | `jmix-reports/reports-flowui/src/main/java/io/jmix/reportsflowui/view/run/ReportRunView.java` | ok |
| `UiMenuConstraint` | type | spring-security-chains | yes | yes | `jmix-security/security-flowui/src/main/java/io/jmix/securityflowui/constraint/UiMenuConstraint.java` | ok |
| `UiProperties` | type | composite-addon-modules | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/UiProperties.java` | ok |
| `UiShowViewConstraint` | type | spring-security-chains | yes | yes | `jmix-security/security-flowui/src/main/java/io/jmix/securityflowui/constraint/UiShowViewConstraint.java` | ok |
| `ViewNavigators` | type | extend-addon-views-entities | yes | yes | `jmix-flowui/flowui/src/main/java/io/jmix/flowui/ViewNavigators.java` | ok |
| `AUTHSERVER_` | wildcard-prefix | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `LDAP` | wildcard-prefix | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `OIDC_` | wildcard-prefix | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `WEBDAV_` | wildcard-prefix | spring-security-chains | yes | yes | `jmix-core/core/src/main/java/io/jmix/core/JmixSecurityFilterChainOrder.java` | ok |
| `RequestMatcherProvider` | wildcard-suffix | spring-security-chains | yes | yes | `jmix-security/security-resource-server/src/main/java/io/jmix/securityresourceserver/requestmatcher/AnonymousRequestMatcherProvider.java` | ok |
| `index` | xml-ext-attr | extend-addon-views-entities | yes | yes | `jmix-flowui/flowui/src/main/resources/io/jmix/flowui/view/view-ext.xsd` | ok |
| `http://jmix.io/schema/flowui/view-ext` | xml-namespace | extend-addon-views-entities | yes | yes | `jmix-flowui/flowui/src/main/resources/io/jmix/flowui/view/view-ext.xsd` | ok |


## Внешние и игнорируемые (для полноты)

| identifier | kind | skill | 2.x | 3.0 | where found | status |
|---|---|---|---|---|---|---|
summary: {'ok': 72, 'external': 18, 'ignored': 9}
