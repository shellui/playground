# Change Log

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](http://keepachangelog.com/)
and this project adheres to [Semantic Versioning](http://semver.org/).

<!---
## [x.y.z] - yyyy-mm-dd

### Added - for new features
### Changed - for changes in existing functionality
### Deprecated - for soon-to-be removed features
### Removed - for removed features
### Fixed - for bug fixes
### Security - for vulnerabilities

See for sample https://raw.githubusercontent.com/favoloso/conventional-changelog-emoji/master/CHANGELOG.md
-->

## [0.6.11] - 2026-12-14

### Security

- The image access log omits the query string and the Referer header. IPv4 addresses store 0 in the last octet. IPv6 addresses keep the first 48 bits. The path and the user agent stop at 200 characters. `GET /health` is not logged.
- Set `SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS` to `host:port` to send that log to UDP syslog. The image tag is `playground`. When the address is set, syslog is the only access log. Otherwise the line goes to stdout.
- When `SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS` is set, nginx sends the error log to that same UDP syslog sink. The tag is `playground` and the level is `warn`. stderr gets no error log. When the address is unset, the error log goes to stderr at `crit`.
- An nginx error line keeps the request line and its query string, the Referer header and its query string, the upstream URL and its query string, and the proxy client address.

### Changed

- The legal notice and the privacy policy name OVH SAS (ovhcloud.com) as the host of the Playground. The servers are in France, in the EU. We keep the Playground access log on that server until the next deployment. OVH rents the server and does not receive the requests.

### Removed

- GitHub Pages deployment. playground.shellui.com serves the Docker image `shellui/playground` on the VPS (Caddy and Coolify).

## [0.6.10] - 2026-12-05

### Changed

- The playground uses `@shellui/cli`, `@shellui/core`, and `@shellui/sdk` 0.10.0.

### Fixed

- A missing file, such as `/assets/x.js` or `/app/assets/x.js`, returns 404 with `Cache-Control: no-cache`, so browsers and proxies don't keep the error. Files that exist keep their cache headers.

## [0.6.9] - 2026-12-05

### Changed

- nginx caches hashed files under `/assets/` and `/app/assets/` for one year as `immutable`. Unhashed favicon and logo files use `public, max-age=86400, stale-while-revalidate=604800`. HTML, `shellui.config.json`, `site.webmanifest`, and `sw.js` keep `no-cache` and ETag so deploys show up after a revalidation.

## [0.6.8] - 2026-12-05

### Fixed

- Redirects from the image are relative, such as `/toaster` to `/toaster/`. Behind a TLS proxy they no longer point to `http` and port 8080, which broke pages in the shell.

## [0.6.7] - 2026-12-04

### Security

- The production image serves the shell and the demo app, and proxies `/api/auth/` to the Shellui auth host. The refresh token stays in the HttpOnly `shellui_refresh` cookie. The image sets `SHELLUI_BFF_SECURE_COOKIE=1`, so the cookie is `Secure`.
- The image sends an enforced Content-Security-Policy from the Shellui CLI, including `frame-ancestors 'self'` and `connect-src` for each service URL the shell fetches, plus `nosniff`, a Referrer-Policy, and HSTS without preload. Those headers are on `/health` and on 404 responses. Names that start with a dot are not served. `/.well-known/` stays available.

### Added

- `GET /health` returns 200. A GitHub release publishes `shellui/playground` to Docker Hub for linux/amd64 and linux/arm64.

### Changed

- GitHub Pages still deploys on pushes to `main`. The image is the host to use once DNS moves.
- The image build runs the static site build on the runner's own platform, so the multi-arch publish does not build it under emulation.

## [0.6.6] - 2026-12-03

### Changed

- Uses Shellui [0.9.5](https://github.com/shellui/shellui/releases/tag/v0.9.5) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`). Installed apps live under `app/`, so Files and Admin from the directory can be installed. The sidebar has more room before Unpin.

## [0.6.5] - 2026-12-03

### Changed

- Uses Shellui [0.9.4](https://github.com/shellui/shellui/releases/tag/v0.9.4) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`). The sidebar selects only the current route, so Home no longer stays selected with Marketplace. `shellui build` writes `marketplace/index.html` when marketplace is on, so a direct Marketplace link is a 200.

## [0.6.4] - 2026-12-03

### Changed

- `allowThirdParty` is `true`. Every app installed at runtime counts as third-party, so with `false` the shell refused every install (`third_party_disabled`). Install, My applications and pins now work on the public playground. Layouts still stay in the browser. The desktop app keeps the marketplace off.

## [0.6.3] - 2026-12-03

### Added

- `static/icons/store.svg` (lucide `store`) for the Marketplace sidebar item, which sits in the bottom section right before Settings. `allowThirdParty` stays `false`.
- Set `aiService.url` to the EU regional AI service so Admin shows MCP statistics and the company MCP URL for Playground.

### Changed

- Uses Shellui [0.9.3](https://github.com/shellui/shellui/releases/tag/v0.9.3) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`).

## [0.6.2] - 2026-12-03

### Fixed

- Theme, language and layout switches from the playground app work again. Uses Shellui [0.9.2](https://github.com/shellui/shellui/releases/tag/v0.9.2) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`). Layouts, Themes, and Language and region set `canUpdateSettings`.

## [0.6.1] - 2026-12-02

### Fixed

- Settings and Login no longer fail to open from the sidebar when signed in. Uses Shellui [0.9.1](https://github.com/shellui/shellui/releases/tag/v0.9.1) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`).

## [0.6.0] - 2026-12-02

### Added

- Shellui Marketplace on the public playground with explicit `url` and `apiUrl`, `allowThirdParty: false` and layout storage in `localStorage`. Home, Settings, Login, and Playground are `locked`.
- Uses Shellui [0.9.0](https://github.com/shellui/shellui/releases/tag/v0.9.0) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`), which ships `marketplace` and `locked` in the config schema. The temporary pnpm patch is removed.
- The desktop app builds with the marketplace off (`tools/desktop/write-desktop-config.mjs`).

## [0.5.3] - 2026-12-01

### Security

- Website, docs, and the shell root omit `safeForAuthToken`. The playground app keeps it.
- The administration homepage loads the playground app, without `safeForAuthToken`. It no longer receives the access token.
- `shellui.config.json` and `.env.prod` leave the company, the admin URL, and the files app unset. Set `SHELLUI_COMPANY_ID`, `SHELLUI_ADMIN_URL`, and `FILES_URL` as Actions variables. The Pages deploy now fails when any is unset, and checks that `dist/web/shellui.config.json` carries their values. The Files item keeps `safeForAuthToken` and stays empty until `FILES_URL` is set.
- The macOS disk image build reads those three names from Actions variables and stops if one is unset.

### Changed

- Uses Shellui [0.8.7](https://github.com/shellui/shellui/releases/tag/v0.8.7) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`).
- Dependencies: React 19.3, i18next 27 with react-i18next 18, `@vitejs/plugin-react` 5, lint-staged 17 and other minor updates.
- Node 26.13.1 (current LTS) in `.nvmrc`, used by CI and the Pages deploy.

## [0.5.2] - 2026-11-18

### Changed

- Uses Shellui [0.8.1](https://github.com/shellui/shellui/releases/tag/v0.8.1) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`).
- The Vite dev server reads `PLAYGROUND_DEV_PORT` and stays on 5173 when that variable is unset. The Shellui dev stack sets 5176, because the admin app uses 5173 ([#30](https://github.com/shellui/playground/pull/30)).
- Dependabot opens npm and GitHub Actions version updates against `develop` ([#33](https://github.com/shellui/playground/pull/33)).

## [0.5.1] - 2026-11-01

### 📚 Documentation

- **Legal:** replaced boilerplate privacy policy, terms and legal texts with reviewed drafts, with legal/*.md as the single source.
- **Legal:** privacy@shellui.com contact, Resend for magic link emails, Fastmail in Australia, security@shellui.com contact.
- **License:** added MIT LICENSE file.

## [0.5.0] - 2026-10-29

### 🏗 Chore

- **Dependencies:** bumped @shellui/cli, core and sdk to 0.7.0-alpha.12.

### 🛠 Improvements

- **Themes:** tiles and the preview show the light and dark variants side by side, with larger color swatches.
- **Home:** the animated dot field from the Shellui windows layout sits behind the top of the page and fades out towards the content. In the floating layout it runs under the glass sidebar. Reduced motion shows a static grid.
- **Themes:** picking a theme applies it right away, without an Apply button. The tiles are a radio group you can move through with the arrow keys.
- **Modals and drawers:** the drawer preview, side picker and home illustration show floating drawers, as in Shellui 0.7.0.

### 🚨 Changed

- Bump to Shellui 0.7.0-alpha.9, so sign-in from the Account page returns there signed in.
- Bump to Shellui 0.7.0-alpha.10 for the redesigned layouts and the macOS title bar strip.
- Bump to Shellui 0.7.0-alpha.11 for the sidebar account block, floating drawers and fresh scripts and styles after an upgrade in `shellui start`.
- macOS desktop app: the traffic lights stay at the system position (no `trafficLightPosition`) and the unused `objc2` crates are gone.

## [0.4.6] - 2026-10-24

### 🚨 Changed

- Bump to Shellui 0.7.0-alpha.7 and use the EU region (company 1) for identity, storage, hosting and email.

## [0.4.5] - 2026-10-21

### 🐛 Bug Fixes

- Fixes sign-in on GitHub Pages with Shellui 0.7.0-alpha.2.

## [0.4.4] - 2026-10-21

### 🛠 Improvements

- Bump to Shellui 0.7.0-alpha.1, pinned exactly: sign-in uses PKCE for web and desktop.
- Requires identity-service 0.9.0 and shellui 0.7.0-alpha.1.

## [0.4.3] - 2026-10-18

### 🐛 Bug Fixes

- The macOS disk image builds again. The redundant `Info.plist` files are gone, and the deep-link plugin registers the URL scheme.

### 🏗 Chore

- CI installs, checks formatting and builds on every pull request and on pushes to `main` and `develop`.

## [0.4.2] - 2026-10-18

### ✨ Feature

- Desktop sign-in returns to `shellui-playground://callback`, with PKCE handled by `@shellui/core`.
- Unsigned universal macOS disk image built in GitHub Actions on tags, releases and manual runs.

### 🛠 Improvements

- Bump to Shellui [0.6.2](https://github.com/shellui/shellui/releases/tag/v0.6.2): desktop dev sign-in and window focus fixes.
- Align `@tauri-apps/api` and `@tauri-apps/cli` with Rust Tauri 2.12.

### 🐛 Bug Fixes

- The macOS disk image loads the bundled playground at `/app`.

### 📚 Documentation

- Add `AGENTS.md` with Shellui writing and design guidelines.
- Document the unsigned macOS disk image and the secrets that turn on signing.

## [0.4.1] - 2026-10-07

### 🛠 Improvements

- Bump to Shellui [0.6.0](https://github.com/shellui/shellui/releases/tag/v0.6.0) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`).

### 🐛 Bug Fixes

- **Shell handshake:** bootstrap shows a visible error if `shellui.init()` fails, and Vite HMR follows `--host` without hard-pinning `localhost`.

## [0.4.0] - 2026-09-18

### 🔒 Security

- Opt in to `safeForAuthToken: true` on every companion navigation item so iframe apps keep receiving the session access token after Shellui 0.5.x H-08 ([shellui#68](https://github.com/shellui/shellui/pull/68)). This demo trusts all playground companion URLs.

### 🛠 Improvements

- Bump to Shellui [0.5.1](https://github.com/shellui/shellui/releases/tag/v0.5.1) (`@shellui/cli`, `@shellui/core`, `@shellui/sdk`).

### ✨ Feature

- Floating Actions demo page (`/#/actions`): `shellui.actions.set` / `clear` with per-control `onClick`, live triggers, and click log. Requires the SDK from [shellui#42](https://github.com/shellui/shellui/pull/42) ([#41](https://github.com/shellui/shellui/issues/41)); feature-detects and shows an alert when `shellui.actions` is missing.
- `pnpm start` runs the iframe Vite app and the shell together (`dev.run` in `shellui.config.json`). Ctrl+C or a Vite crash stops both. `pnpm start:app` remains as an escape hatch.
- **Desktop (Tauri):** root `tauri.conf.json` sets the app name to **Playground** and uses a padded dock icon (`static/icon.png`, Apple ~824/1024 grid).
- Layout page: categorized pickers (Sidebar, Top bar, Floating, Experimental) with theme-colored schematic previews for `sidebar`, `sidebar-inset`, `app-bar`, `app-bar-inset`, `floating`, and `windows`.

### 🚨 Changed

- Depend on local sibling `@shellui/cli`, `@shellui/core`, and `@shellui/sdk` via `link:../shellui/packages/*` so the playground runs against the monorepo source (including the floating layout). Use `pnpm build:sdk` after SDK changes.
- Merge the nested `app/` package into the playground root: one `package.json`, one pnpm lockfile. Use `pnpm start` (Shellui CLI) and `pnpm start:app` (Vite) locally; `pnpm build` still writes the GitHub Pages artifact to `dist/web/` (shell) and `dist/web/app/` (iframe app).
- Use Tailwind v4 (`@tailwindcss/vite`) for the iframe app so it can share the package with the shell (Tailwind v3 at the project root broke `shellui build`).

### 🐛 Bug Fixes

- Give the Vite app its own cache (`node_modules/.vite-app`) so it does not overwrite the shell’s prebundled deps. Sharing `node_modules/.vite` broke Settings (`react-markdown` failed to load).

## [0.3.0] - 2026-08-24

### 🛠 Improvements

- Add storage and playground within admin
- Bump to shellui 0.4.1
- Add favicon
- Display the product name as Shellui (not ShellUI) in playground copy

## [0.2.0] - 2026-02-20

### 🛠 Improvements

- Bump Shellui to 0.2.0

### 🐛 Bug Fixes

- Minor bug fixes

## [0.1.0] - 2026-02-09

### ✨ Feature

- First playground version with sidebar layout, English and French language support, sebastienbarbier theme, navigation items (Playground, Docs, Shellui, Sebastienbarbier, Settings), and Sentry cookie consent
