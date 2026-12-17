---
name: jmix-composite-addon-modules
description: Use when working in a Jmix composite build (settings.gradle with includeBuild) or in an add-on / multi-module project: module hierarchy and @JmixModule, module.properties, add-on views and routes, splitting backend and UI add-ons, additional data stores in add-ons, mixed Jmix or Gradle versions across subprojects, running Gradle tasks per subproject. Not for creating entities, views or changelogs themselves.
---

# Composite builds, add-ons and multi-module Jmix projects (2.x / 3.x)

Model: an **application** and **add-ons** are separate Gradle builds; a **composite** (`includeBuild`) lets Gradle substitute add-on artifacts with the add-on sources. An add-on = functional module + starter module (Spring Boot auto-configuration). All Jmix modules (framework, add-ons, your app) form a **dependency hierarchy**; the application is always last.

For generation use toolkit skills `jmix-create-entity`, `jmix-create-liquibase-changelog` (it has `references/add-on-changelogs.md`), `jmix-create-list-view` / `jmix-create-detail-view` (they cover `DefaultMainViewParent`), and the "Gradle tasks in a composite project" section of the toolkit's `jmix` skill (jmix-framework/jmix-agent-toolkit). To extend an add-on entity/view see `jmix-extend-addon-views-entities`.

Sources: [Composite Projects](https://docs.jmix.io/jmix/studio/composite-projects.html), [Creating Add-ons](https://docs.jmix.io/jmix/modularity/creating-add-ons.html), [Extending Functionality](https://docs.jmix.io/jmix/modularity/extension.html), API: [`JmixModules`](https://docs.jmix.io/api/3.0/io/jmix/core/JmixModules.html), [`DefaultMainViewParent`](https://docs.jmix.io/api/3.0/io/jmix/flowui/view/DefaultMainViewParent.html).

## 1. Module hierarchy

- Add-on main class: `@Configuration @ComponentScan @JmixModule(dependsOn = {EclipselinkConfiguration.class, FlowuiConfiguration.class, ...})`. `@JmixModule.id` defaults to the configuration class package; it must be unique, so give test configurations their own id (`...base.test`).
- The `dependsOn` list must match the Gradle dependencies; Studio's "Settings → Dependencies Between Subprojects" keeps both in sync and blocks cycles. Do not edit one side by hand.
- At startup `io.jmix.core.JmixModulesProcessor` logs `Using Jmix modules: [...]`. **The application module must be last**; if not, `dependsOn` is wrong. Changelog order and property override both follow this order.

## 2. `module.properties` and the `Environment` trap

```java
@PropertySource(name = "com.company.sample.base",            // = module id
                value = "classpath:/com/company/sample/base/module.properties")
```
- The `@PropertySource` `name` must equal the module id.
- `Environment.getProperty(...)` returns only the **final** value (application wins). To read the values of **all** modules use `JmixModules#getPropertyValues("jmix.ui.menu-config")` (core to application order).
- Consequence: framework code that reads a single-valued property from `Environment` does not see the add-on's value. When something declared in an add-on "does nothing", first check whether the consumer reads `Environment` or `JmixModules`.
- `rest-services.xml` registered by an add-on via `module.properties`: in older 2.x (reported on 2.5.1, issue #4417) the REST add-on read `jmix.rest.services-config` only from the application module, so the add-on's file was ignored; the thread workaround was `@RestService`/`@RestMethod` ([en6473](https://forum.jmix.io/t/6473)). In 2.8.7 and 3.0.3 `RestServicesConfiguration` reads `JmixModules#getPropertyValues("jmix.rest.services-config")`, so configs from all modules are loaded.

## 3. Add-on views and UI

- An add-on has no `MainView`. Use `@Route(value = "...", layout = DefaultMainViewParent.class)`; it resolves the main view from `UiProperties#getMainViewId()`. Do not import the application's `MainView` into an add-on.
- `@DialogMode` only sets size/modality; the view opens in a dialog when the opening action/navigation asks for dialog mode (staff in [en5044](https://forum.jmix.io/t/5044); the add-on-specific part of that thread stayed unanswered).
- Frontend resources are built by the application. In a multi-module project `bootRun` may miss JS/Node modules while `bootJar` works: staff advice is to use the Jmix run configuration (since 2.5.0) and make sure `vaadinBuildFrontend` runs ([en6651](https://forum.jmix.io/t/6651)). For frontend failures see the Vaadin build output, not the add-on code.
- No confirmed hot deploy for add-ons in a composite as of [en4558](https://forum.jmix.io/t/4558) (staff: "we'll check"); restart the app after add-on changes.

## 4. Backend add-on + UI add-on

To share entities and services between a full-stack app and a REST-only app, staff recommend two add-ons per functional module: **backend** and **UI** (UI depends on backend). A REST-only app includes only the backend; this is how most standard Jmix add-ons are built ([en7034](https://forum.jmix.io/t/7034)). In the backend add-on:
- remove `jmix-flowui-*` (and other `*-flowui-*`) starters from `build.gradle`, and `FlowuiConfiguration` from `@JmixModule(dependsOn)`;
- keep `jmix-core-starter` and `jmix-eclipselink-starter`;
- after trimming, check that the user/security entities are still found (the thread ended with a JPQL "abstract schema type unknown" error for a custom user entity, unresolved).

## 5. Data stores in add-ons

Add-ons use the **main** data store (e.g. Quartz tables). Staff answer in [en6705](https://forum.jmix.io/t/6705): if the app is a separate service, connect its database as the *main* store so every add-on uses it; use an *additional* store plus `@Store` on entities only for a database shared with other services. Whether the entity belongs to an additional store is also a changelog question: see `jmix-create-liquibase-changelog`.

## 6. Versions across subprojects (frequent silent failure)

- All subprojects of one composite should use the **same Jmix version / BOM and Jmix Gradle plugin version**. Mixed versions put two copies of `io.jmix.*` on the classpath; one thread ended with Liquibase `Found 2 files with the path '/io/jmix/data/liquibase/changelog.xml'` (staff diagnosis, [en4150](https://forum.jmix.io/t/4150)).
- Every subproject has its own Gradle wrapper. After an upgrade, `distributionUrl` must be the required Gradle version in **all** `gradle-wrapper.properties`; the Vaadin plugin failed in one subproject on an old wrapper ([en6371](https://forum.jmix.io/t/6371)).
- After a version bump run `vaadinClean` if the frontend bundle misbehaves ([en6667](https://forum.jmix.io/t/6667)).

## 7. Gradle in a composite

From the aggregator root, run tasks by included-build path: `./gradlew :jmix-subproject:tasks --all`, `./gradlew -Pvaadin.productionMode=true :jmix-subproject:bootJar` (docs). Gradle builds the other included projects automatically. The root usually has no `compileJava`/`test` of its own. Check one module at a time; avoid a full multi-build test run per step.

## 8. Cheap checks

1. For each subproject: `rg -n "io.jmix|jmix" build.gradle gradle.properties` and compare the platform version; `cat gradle/wrapper/gradle-wrapper.properties | rg distributionUrl`.
2. `rg "@JmixModule"`: ids are unique; `dependsOn` mirrors the Gradle dependencies; no add-on imports application classes.
3. `rg "layout = MainView.class"` inside add-on modules: should be `DefaultMainViewParent.class`.
4. `rg "@Store\("` and `additional-stores`: each add-on entity belongs to the store you expect.

## With Jmix Navigator (planned, not yet implemented)

The module map (DESIGN §7.5, ROADMAP 3a) is designed to show Gradle projects and included builds with typed edges (`replacesEntity`, `overridesView`, `implements`, `listensTo`, §4.2), the `appClosure` of each application, **duplicate view ids / routes / menu ids / entity names within one closure** as conflicts without a verdict, and the boundary checks of §7.4/§9.1: different BOM or plugin versions inside one composite, `core` importing Flow UI. Until it exists, use the `rg` checks above.
