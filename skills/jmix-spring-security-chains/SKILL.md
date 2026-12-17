---
name: jmix-spring-security-chains
description: Use when a Jmix 2.x/3.x app needs public or anonymous access (views, static files, controllers, REST endpoints), custom Spring Security SecurityFilterChain beans, token-protected custom endpoints, or when you debug "Denied access", 403 on POST, redirects to the login view, or two security add-ons (OIDC and Authorization Server) in one app. Not for designing resource/row-level roles (use jmix-create-resource-role).
---

# Spring Security chains, anonymous access and public endpoints in Jmix

Jmix security = Spring Security `SecurityFilterChain` beans + Jmix resource roles. The Flow UI chain from the framework has the **lowest priority and is invoked last**; chains from add-ons (OIDC, Authorization Server) are invoked **before** it. Your own chain must have an order lower than the Jmix ones.

Roles (what a user may see/do) are a different layer: use `jmix-create-resource-role` from jmix-framework/jmix-agent-toolkit. This skill covers URL-level access.

Sources: [Custom Endpoints](https://docs.jmix.io/jmix/security/custom-endpoints.html), [`JmixSecurityFilterChainOrder`](https://docs.jmix.io/api/3.0/io/jmix/core/JmixSecurityFilterChainOrder.html), [View Annotations](https://docs.jmix.io/jmix/flow-ui/views/view-annotations.html), [Users](https://docs.jmix.io/jmix/security/users.html). Docs checked for 2.8 and 3.0.

## 1. Add a chain (the only supported way to open a URL)

```java
@Configuration
public class PublicSecurityConfiguration {
    @Bean
    @Order(JmixSecurityFilterChainOrder.CUSTOM)          // or CUSTOM - 10, CUSTOM - 20 ...
    SecurityFilterChain publicFilterChain(HttpSecurity http) throws Exception {
        http.securityMatcher("/public/**")
            .authorizeHttpRequests(a -> a.anyRequest().permitAll());
        return http.build();
    }
}
```

- Always set `securityMatcher(...)`: only matched requests go to your chain, the rest still reach Jmix. A chain without a matcher takes every request.
- Order constants in `JmixSecurityFilterChainOrder`: `CUSTOM` (use it and `CUSTOM - n` for your chains), `FLOWUI`, `STANDARD_SECURITY`, `CORE_SECURITY`, `OIDC_*`, `AUTHSERVER_*`, `LDAP*`, `WEBDAV_*`. Docs also use `JmixSecurityFilterChainOrder.FLOWUI - 10` for resources that must be served before the Flow UI chain (e.g. login-form styles of the Authorization Server).
- Do **not** replace the framework's Flow UI security configuration; add a chain with higher precedence ([forum 3504](https://forum.jmix.io/t/3504), staff).

### Public static files
Either a chain as above, or bypass Spring Security completely:
```java
@Bean WebSecurityCustomizer webSecurityCustomizer() { return web -> web.ignoring().requestMatchers("/images/**"); }
```
A resource that is not public for the anonymous user ends in a redirect to the login view; this is what looked like a "login page bug" in [en4925](https://forum.jmix.io/t/4925) (fix: a `FLOWUI - 10` chain with `permitAll` for the resource path).

### Public / anonymous controllers
Plain `@RestController` is enough, no separate servlet ([en4635](https://forum.jmix.io/t/4635)). POST returns 403 because of CSRF unless the chain disables it for that path:
```java
http.securityMatcher("/greeting/**")
    .authorizeHttpRequests(a -> a.anyRequest().permitAll())
    .csrf(csrf -> csrf.disable());          // only for this matcher
JmixHttpSecurityUtils.configureAnonymous(http);   // sets Jmix anonymous user into the security context
```
Never disable CSRF globally.

### Token-protected custom endpoints (Authorization Server or OIDC add-on)
Docs (2.8/3.0): properties `jmix.resource-server.authenticated-url-patterns` and `jmix.resource-server.anonymous-url-patterns`, or beans implementing `AuthenticatedUrlPatternsProvider` / `AnonymousUrlPatternsProvider` (package `io.jmix.securityresourceserver.requestmatcher.urlprovider`), or `*RequestMatcherProvider` when the HTTP method matters. `jmix.resource-server.*` belongs to the resource server used by the Authorization Server and OIDC add-ons. `jmix.rest.anonymous-url-patterns` belongs to the generic REST API add-on (`jmix-rest`, read by `CustomRestAuthorizedUrlsProvider`); a 2.3.1 thread used it for `@RestService` endpoints and got 403 until the Authorization Server add-on was present ([en5248](https://forum.jmix.io/t/5248)). Pick the key of the add-on that actually serves the endpoint, and check the property name in the docs of the project's Jmix version.

## 2. Anonymous access to a view

- By default the anonymous user may open only the login view.
- Simplest: `@com.vaadin.flow.server.auth.AnonymousAllowed` on the view. To show it without the main menu, drop `layout = MainView.class` from `@Route` ([en4968](https://forum.jmix.io/t/4968), staff).
- Alternative since Jmix 2.2.2 (per staff in that thread, issue #3022): give the anonymous user a UI resource role with a `@ViewPolicy` for the view, assigned in `DatabaseUserRepository#initAnonymousUser` (`DatabaseUserRepository` is a class from the project template, not from the framework). Anonymous has no roles by default (docs, Users).

## 3. Triage "Denied access" / "Access denied"

1. Read the log line `io.jmix.core.AccessLogger : Denied access to [view|menu item: X] for user [u] by <Constraint>` (logger at DEBUG: `logging.level.io.jmix.core.AccessLogger=DEBUG`). `UiShowViewConstraint` = missing `@ViewPolicy`; `UiMenuConstraint` = missing menu policy.
2. A minimal UI role must allow the main view and the login view. A thread found wrong ids in a hand-written minimal role; correct form: `@ViewPolicy(viewIds = "MainView")` and `@ViewPolicy(viewIds = "LoginView")` with `@SpecificPolicy(resources = "ui.loginToUi")` ([en4178](https://forum.jmix.io/t/4178), accepted answer).
3. Which chain handled a request: `logging.level.org.springframework.security=DEBUG`.

## 4. Known traps (verify the version before applying)

- **Two add-ons, two resource-server chains.** OIDC and Authorization Server each register a chain for the API. Since Jmix 2.6 (new Spring Security validation of duplicate matchers) the app fails at startup. Staff workaround: disable the "opposite" default: `jmix.oidc.use-default-jwt-configuration=false` if tokens come from the Authorization Server, or `jmix.authserver.use-default-resource-server-configuration=false` if tokens come from the OIDC provider; only one chain can handle a request ([en6799](https://forum.jmix.io/t/6799)).
- **Sessions drop in production on 2.2.x**: logs showed 403 from CSRF on `POST /VAADIN/push`. Staff workaround (a `FLOWUI - 10` chain for `/VAADIN/push/**` with CSRF disabled) fixed it; root cause is a Vaadin bug ([vaadin/flow#19075](https://github.com/vaadin/flow/issues/19075)). Apply only if the log shows exactly this 403, and re-check after upgrading ([en4691](https://forum.jmix.io/t/4691), [ru1704](https://forum.jmix.ru/t/1704)).
- **Keycloak/OIDC logout** redirect errors (`authorization_request_not_found`) are a tracked issue with a forum workaround, not a chain-order problem ([ru1631](https://forum.jmix.ru/t/1631)).
- Do not copy a security snippet from a Jmix 1.x/CUBA answer: the 1.x security mechanisms are different.

## 5. Cheap checks

1. `rg "SecurityFilterChain|@Order\(" src` in the app **and** add-on modules: every chain has `securityMatcher`, an order below the Jmix constants it must precede, and no two chains share a matcher and order.
2. `rg "csrf\(.*disable"`: each occurrence sits in a chain limited by `securityMatcher`.
3. Start the app once and request one public and one protected URL (curl or `@UiTest`/MockMvc); a full test suite is not needed.

## With Jmix Navigator (planned, not yet implemented)

A read-only list of `SecurityFilterChain` beans per module with their `@Order` and `securityMatcher` text, plus `@ResourceRole` policies that mention a given view id (roles are scanned per DESIGN §5.4; listing chains is a proposal, not in DESIGN yet), would let the agent answer "which chain serves this URL" and "which role opens this view" from the graph. Not available yet: until then use the `rg` checks above.
