---
name: jmix-extend-addon-views-entities
description: Use when you must change an entity, a Flow UI view or a Spring bean that comes from a Jmix add-on, the framework, or another module of a composite project (extend an add-on view, add attributes to an add-on entity, replace a service bean). Not for creating new entities or views from scratch.
---

# Extending add-on entities, views and beans (Jmix 2.x / 3.x)

Rule of thumb: **Jmix overrides by identity, not by name or file path.** An entity is replaced by `@ReplaceEntity`, a view by reusing the *same* `@ViewController` id, a bean by type with `@Primary`. If the id/type differs, the add-on keeps using the original and your code looks "ignored".

For brand-new entities/views use the toolkit skills `jmix-create-entity`, `jmix-create-detail-view`, `jmix-create-list-view`, `jmix-create-liquibase-changelog` (jmix-framework/jmix-agent-toolkit). This skill covers only the extension step.

Sources: [Extending Functionality](https://docs.jmix.io/jmix/modularity/extension.html), [`ExtendedEntities` API](https://docs.jmix.io/api/3.0/io/jmix/core/ExtendedEntities.html).

## 1. Extend an entity

```java
@JmixEntity
@Entity
@ReplaceEntity(Department.class)          // io.jmix.core.entity.annotation.ReplaceEntity
public class ExtDepartment extends Department {
    @Column(name = "DESCRIPTION")
    private String description;
    // getters/setters
}
```

- `@ReplaceEntity` makes `ExtDepartment` the effective class everywhere: `DataManager` returns it, references of other entities (`employee.getDepartment()`) are instances of it, metadata for both Java classes is the ext meta-class. Cast where you need new attributes.
- Without `@ReplaceEntity` a subclass is a *different* entity. Reusing the base view for it breaks: the detail view resolves the entity type from its generic parameter and fails with `Invalid item's metaClass` ([ru1692](https://forum.jmix.ru/t/1692), staff: the intended mechanism is replacement).
- If the base entity declares no inheritance strategy, new columns go into the base table → you still need a Liquibase changelog (`jmix-create-liquibase-changelog`).
- Original class/meta-class from the effective one: `ExtendedEntities#getOriginalClass`, `#getOriginalMetaClass`; effective from the original: `#getEffectiveClass`, `#getEffectiveMetaClass`, `#getExtendedClass`.
- `@InstanceName` on the replaced entity: the docs example redeclares `@InstanceName` in the ext class. A thread reports the base instance name still wins ([en4093](https://forum.jmix.io/t/4093), unresolved; staff pointed at `io.jmix.core.impl.InstanceNameProviderImpl`). Verify with a quick test before relying on it.

## 2. Override a view

Controller keeps the **base view id**. Do not invent `ext_`/`Ext` ids.

```java
@Route(value = "departments", layout = MainView.class)   // add-on has no MainView: use DefaultMainViewParent
@ViewController("base_Department.list")                  // SAME id as the base view
@ViewDescriptor("ext-department-list-view.xml")
public class ExtDepartmentListView extends DepartmentListView { }
```

```xml
<view xmlns="http://jmix.io/schema/flowui/view"
      title="msg://com.company.sample.base.view.department/departmentListView.title"
      messagesGroup="com.company.sample.base.view.department"
      extends="com/company/sample/base/view/department/department-list-view.xml">
    <layout>
        <dataGrid id="departmentsDataGrid">
            <columns><column property="description"/></columns>
        </dataGrid>
    </layout>
</view>
```

- **Same `@ViewController` id → every caller (menu, add-on code, `ViewNavigators`) gets your view.** A new id creates a second view and the add-on keeps opening the old one. Seen in [en5217](https://forum.jmix.io/t/5217) (`ext_` prefix on a notifications dialog; fix = original id `ntf_ReceivedInAppNotificationsDialog`), [en7277](https://forum.jmix.io/t/7277) (Reports detail view; community answer: reuse the original id and route, not an `ext_` id).
- The descriptor contains only the **changed part**. Merge rules (docs): match by `id`; for `button` by `action`, for `column` by `property`/`key`, for `property` by `name`; if no match and exactly one element with that path/name exists, it is overridden; otherwise a new element is appended. Insert at a position with `xmlns:ext="http://jmix.io/schema/flowui/view-ext"` and `ext:index="0"`.
- `messagesGroup` of the ext view must equal the parent's, otherwise messages are looked up in the wrong bundle. For controllers using `MessageBundle` call `messageBundle.setMessageGroup("<parent group>")` before `super.onInit(event)` (docs example).
- Extended attribute that is a reference: add it to the fetch plan of the view's `<collection>`/`<instance>` (`<fetchPlan extends="_base">`) to avoid N+1; also see `jmix-configure-fetch-plan` in the toolkit.
- Overriding add-on logic: override `public`/`protected` methods of the base controller (e.g. Reports run view `ReportRunView`, [en5622](https://forum.jmix.io/t/5622)). Prefer the Studio wizard "Override an existing view" for the first skeleton.

## 3. Override a Spring bean

Jmix looks beans up by **type**, never by name (docs). Subclass the bean (or implement the interface) and declare a `@Primary @Bean` in any `@Configuration`/main class:

```java
@Primary
@Bean
ExtDepartmentService extDepartmentService() { return new ExtDepartmentService(); }
```

- Do not rely on `@Component("same_name")` shadowing, and do not invent `@Replace`-style annotations.
- If the bean already has another `@Primary` subclass, remove it with the application property `jmix.core.exclude-beans`.
- When several modules provide implementations of one interface and you need the lowest one in the hierarchy: `JmixModulesAwareBeanSelector`.

## 4. Cheap checks before you report done

1. `rg '@ViewController\("<id>"'` over the application **and** the add-on sources: exactly one controller per id in your closure (a second one with the same id is a conflict; which one wins is a runtime decision, so do not guess).
2. `rg '@ReplaceEntity'`: replaced entity has one replacement; no entity extends the base entity *without* `@ReplaceEntity` while reusing base views.
3. Ext descriptor `extends=` path exists and `messagesGroup` equals the parent's.
4. Compile only the changed module, then open the view in a single `@UiTest` (see `jmix-create-test`); no full suite needed.

## With Jmix Navigator (planned, not yet implemented)

The static graph is designed to provide these facts (DESIGN §4.2, §7.5): `replacesEntity` edges (entity → replaced entity, per module), `overridesView` / duplicate view ids and routes inside one app closure shown as a **conflict without a verdict** (the winner is not decided statically), and the module map showing which module owns each side. Once available, ask the MCP/CLI "where is entity X replaced" / "who else defines view id Y" instead of grepping.
