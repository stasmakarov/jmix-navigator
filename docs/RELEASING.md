# Releasing Jmix Navigator (VS Code extension)

This repository ships the **Jmix Navigator** VS Code extension as a `.vsix`. Releases are tag-driven; CI builds and attaches the VSIX to a **draft** GitHub Release. Publishing to [Open VSX](https://open-vsx.org/) is a separate, manually approved job (not the VS Code Marketplace or npm).

## One-time setup (repository owner)

### Open VSX publisher namespace

1. Sign in at [open-vsx.org](https://open-vsx.org/) with the account that should own the extension.
2. Create a **namespace** matching the extension `publisher` in `packages/vscode/package.json` (currently `stasmakarov`).
3. If the namespace is an organization, complete any verification Open VSX requires for that namespace.

### `OVSX_PAT` secret

1. In Open VSX, open your profile → **Access Tokens** and create a token with permission to **publish** extensions for that namespace.
2. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**
3. Name: `OVSX_PAT`, value: the token from step 1.

### `openvsx` GitHub Environment

The workflow job `publish-openvsx` uses environment **`openvsx`** so publication waits for human approval.

1. **Settings → Environments → New environment** → name it `openvsx`.
2. Enable **Required reviewers** and add one or more trusted maintainers.
3. (Optional) Restrict deployment branches to tags matching `v*.*.*`.
4. Add environment secret `OVSX_PAT` here instead of (or in addition to) the repository secret if you prefer environment-scoped credentials.

If `OVSX_PAT` is missing, the publish job logs a clear skip message and exits successfully so the draft release and build artifacts still complete.

## Cut a release

1. **Bump version** in `packages/vscode/package.json` (semver). Keep related package versions in sync if you maintain them elsewhere; the release gate only checks the VS Code extension version.
2. **Update** `packages/vscode/CHANGELOG.md` with the release notes for this version.
3. **Verify locally** (from repo root):
   ```bash
   npm ci
   npm run build
   npm run lint
   npm run typecheck
   npm run test
   npm run package
   ```
   Optional checks:
   ```bash
   npx @vscode/vsce ls packages/vscode/jmix-navigator-<version>.vsix
   # or: unzip -l packages/vscode/jmix-navigator-<version>.vsix | grep -E 'mcp-server/cli.js|LICENSE'
   ```
4. **Commit** the version and changelog changes on `main` (or merge via PR).
5. **Tag** the commit that contains the bumped `package.json` version:
   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
   The tag **must** be `v` + the exact `version` field (e.g. tag `v0.1.0` for `"version": "0.1.0"`). A mismatch fails the release workflow.
6. Watch the **Release** GitHub Actions workflow:
   - Job **build-release** runs tests, packages the VSIX, and creates a **draft** GitHub Release with the `.vsix` attached.
7. **Review the draft release** on GitHub: edit notes if needed, then **Publish release** when ready for users to download the VSIX from GitHub.
8. **Approve Open VSX** (if you use it):
   - Open the workflow run → job **publish-openvsx** → approve the `openvsx` environment when prompted.
   - After approval, the job runs `ovsx publish` with the same VSIX artifact.

## What we do not publish in this pipeline

- **Visual Studio Marketplace** — not configured; only Open VSX optional job.
- **npm** — workspace packages remain private to the monorepo; consumers install via VSIX or build from source.

## CI vs release

- **[CI workflow](../.github/workflows/ci.yml)** runs on every push to `main` and on pull requests (multi-OS matrix, Node 20/22 on Ubuntu).
- **[Release workflow](../.github/workflows/release.yml)** runs on version tags `v*.*.*`. **workflow_dispatch** builds, tests, and packages the VSIX (artifact only); draft GitHub Release and Open VSX publish run on tag pushes only.