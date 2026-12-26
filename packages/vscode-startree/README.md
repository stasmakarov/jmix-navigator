# Jmix Navigator StarTree

Companion [VS Code](https://code.visualstudio.com/) extension for [Jmix Navigator](https://github.com/stasmakarov/jmix-navigator). It renders the project **focus graph** as an interactive hyperbolic tree powered by [@digitilius/poincare](https://github.com/digitilius/poincare).

**Requires** the main `stasmakarov.jmix-navigator` extension (Apache-2.0). StarTree connects through the published `JmixNavigatorApi` (`jmix-navigator/api`).

> Independent community tool, not affiliated with, endorsed by, or sponsored by Haulmont or Jmix. Jmix is a trademark of Haulmont.

## License

PolyForm Small Business License 1.0.0 — see [LICENSE](./LICENSE). This package is **not** Apache-2.0; the core monorepo packages remain Apache-2.0 only.

## Commands

- **Jmix Navigator StarTree: Open Focus View** — pick a focus target and open the StarTree panel.
- **Jmix Navigator StarTree: Focus Object** — open or re-center the panel on a node id (QuickPick when omitted).

## Development

From the repository root:

```bash
npm install
npm run build -w jmix-navigator-startree
npm run package:startree
```