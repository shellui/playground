# Playground development notes

Details for people working on the playground. The [README](../README.md) has the short version.

To run only the Vite app: `pnpm start:app`. To run only the shell: `shellui start --shell-only`.

## Desktop (Tauri)

```bash
pnpm start:desktop   # shell + Vite + native window
```

Branding comes from root [`tauri.conf.json`](../tauri.conf.json) (`productName`: **Playground**, icon: [`static/icon.png`](../static/icon.png) padded to Apple's dock grid). Requires a Shellui CLI that syncs root `tauri.conf.json` (0.5.1+).

`pnpm start:desktop` signs in with `shellui-playground-dev`. Installed builds keep `shellui-playground`. The macOS window uses an overlay titlebar, and the shell can unminimize, show, and focus that window when the sign-in link arrives.

## macOS disk image

GitHub Actions builds an unsigned universal macOS disk image for Playground. The image contains both Apple silicon and Intel code (`aarch64` and `x86_64`).

Publish a GitHub release on a version tag such as `v0.4.0`, or push that tag yourself. This repo already marks releases with `v*` tags. The workflow attaches `Playground_<version>_universal.dmg` to the [GitHub release](https://github.com/shellui/playground/releases).

To build without publishing a release, open the Actions tab, choose **Desktop macOS**, and run the workflow on your branch. Download the `Playground-macos-universal` artifact. That artifact is the disk image.

The disk image contains the Shellui shell and the React playground. `vite build` writes the playground to `dist/web/app` (Vite `base` `/app/`). Navigation opens that build because the workflow sets `PLAYGROUND_APP_URL=/app` and `DOTENV_CONFIG_PATH=.env.prod`, the same values `pnpm build` and `pnpm build:desktop` load from [`.env.prod`](../.env.prod). That file also supplies `WEBSITE_URL` and `DOCS_URL`. It leaves `SHELLUI_COMPANY_ID`, `SHELLUI_ADMIN_URL`, and `FILES_URL` unset. The disk image job reads those three from Actions variables, the same names as the Docker image publish, and stops if one is unset. Without `PLAYGROUND_APP_URL=/app`, navigation falls back to `http://localhost:5173` and the window never shows the bundled app.

The disk image is unsigned, so Gatekeeper blocks the first open:

1. Open the disk image and drag Playground into Applications.
2. Control-click Playground, choose Open, then choose Open again.
3. If macOS blocks it after that, open System Settings, then Privacy & Security, and choose Open Anyway.

Clear the download quarantine flag in Terminal:

```bash
xattr -dr com.apple.quarantine /Applications/Playground.app
```

Signing and notarization stay off until all of these repository secrets are set:

- **APPLE_CERTIFICATE**: base64-encoded `.p12` certificate
- **APPLE_CERTIFICATE_PASSWORD**: password for that `.p12`
- **APPLE_SIGNING_IDENTITY**: keychain identity, such as `Developer ID Application: Shellui (your_team_id)`
- **APPLE_ID**: Apple ID email for notarization
- **APPLE_PASSWORD**: app-specific password for that Apple ID
- **APPLE_TEAM_ID**: Apple Team ID

When every secret above is present, the same workflow signs and notarizes the disk image. If a secret is missing, the workflow does not set `APPLE_*`. It builds an unsigned disk image and uploads that image.

## Scripts

| Script               | What it does                                                                        |
| -------------------- | ----------------------------------------------------------------------------------- |
| `pnpm start`         | `shellui start` - companion Vite app + shell (exits if the app dies)                |
| `pnpm start:app`     | `vite` - embedded React app only (escape hatch)                                     |
| `pnpm start:desktop` | `shellui start --app` - native Tauri window (**Playground** + dock icon)            |
| `pnpm build`         | `shellui build` then `vite build` (production env from [`.env.prod`](../.env.prod)) |
| `pnpm build:sdk`     | Rebuild `@shellui/sdk` in the sibling `../shellui` monorepo                         |
| `pnpm preview`       | Vite preview of the app                                                             |
| `pnpm serve:dist`    | Serve the production build from `dist/web/` locally                                 |

`pnpm build` loads [`.env.prod`](../.env.prod) (via `DOTENV_CONFIG_PATH`) so navigation URLs in `shellui.config.json` resolve to production values (`${PLAYGROUND_APP_URL}`, `${WEBSITE_URL}`, `${DOCS_URL}`). Local `pnpm start` keeps the `${VAR:-default}` localhost defaults unless you set them in `.env`.

Leave `SHELLUI_COMPANY_ID`, `SHELLUI_ADMIN_URL`, and `FILES_URL` unset in the starter. The admin URL stays empty. The Files item keeps `safeForAuthToken`, but its URL and `storage.filesUrl` stay empty until you set `FILES_URL`. Setting `FILES_URL` points the Files item at that app, and the shell shares the access token with that origin.

The Docker image publish and the macOS disk image read the same three Actions variables (repository Settings, Secrets and variables, Actions, Variables). Both stop when any of them is unset or empty.

When any of the three is set, the image build runs `node tools/config/check-hosted-config.mjs env` and then `... dist`, which compares `dist/web/shellui.config.json` with the variables. The disk image job runs `... dist` after the build. CI builds on pull requests do not need the variables.

`pnpm start:desktop` and `pnpm build:desktop` first write `.shellui-desktop/shellui.config.json` with the marketplace off and set `SHELLUI_CONFIG` to it, because the desktop app does not include the marketplace. The disk image workflow does the same. How to test Shellui Marketplace against [marketplace](https://github.com/shellui/marketplace) and [marketplace-service](https://github.com/shellui/marketplace-service) is in the [README](../README.md#test-shellui-marketplace-locally).

## Build for Production

```bash
pnpm build
```

Output (the Docker image serves this build):

- `dist/web/` - shell
- `dist/web/app/` - embedded app (`PLAYGROUND_APP_URL=/app`, Vite `base` `/app/`)

## Production image

The image serves that same build on port 8080. nginx proxies `/api/auth/` to the Shellui auth host, so the refresh token stays in the `shellui_refresh` cookie. The VPS runs this image in Coolify, and Caddy serves it at playground.shellui.com. Redirects use relative `Location` headers (`absolute_redirect off`), so a TLS proxy in front keeps `https` and the public host.

```bash
docker build -t playground .
docker run --rm -p 8080:8080 playground
```

`GET /health` returns 200. Open `http://127.0.0.1:8080`. A published GitHub release pushes `shellui/playground` to Docker Hub.

The image build reads `SHELLUI_COMPANY_ID`, `SHELLUI_ADMIN_URL`, and `FILES_URL`, the same names as the disk image. Leave them empty for a local image. `SHELLUI_IDENTITY_URL` defaults to `https://id.eu.shellui.com`. `SHELLUI_BFF_SECURE_COOKIE=1` is set in the image, so the refresh cookie is `Secure`. Set it to `0` when you open the container over http.

### Access and error logs

nginx writes one JSON line per request. The line has no query string and no Referer header. `GET /health` is not logged. The image default access log is off, so the full client IP is not written there.

The client IP is the last address in `X-Forwarded-For`. When that header is absent, nginx uses the connection address. An IPv4 address is stored with `0` in the last octet. An IPv6 address keeps the first 48 bits. Any other value is stored as `-`. The path and the user agent are cut at 200 characters.

Two variables pick the sink:

- `SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS`: `host:port` of the SigNoz UDP syslog receiver. When this is set, syslog is the only access log and the only error log.
- `SHELLUI_ACCESS_LOG_SYSLOG_TAG`: syslog tag for both logs. The image sets `playground`.

Leave the address unset and the access line goes to stdout. The error log then goes to stderr at `crit`.

An error line keeps the request line and its query string. It keeps the Referer header and its query string, and the upstream URL and its query string. The client field is the address of the proxy that connected to nginx.

When the address is set, those lines go to the syslog sink at `warn`. stderr gets no error log. Trim those fields in the log collector when policy requires it.

nginx opens its package error log, a symlink to stderr, unless a file log is set. The image points that file log at `/dev/null` with level `emerg`.

The tag allows letters, digits, and underscores. The address allows letters, digits, `.`, `:`, `_`, and `-`. Any other character stops the container before nginx starts. The auth host on `127.0.0.1:8090` does not write client addresses.

## Project Structure

```
package.json            # One package: Shellui CLI + Vite app
shellui.config.json      # Shell (navigation, themes, layout, backend)
static/                 # Shell assets copied into dist/web
src/                    # Embedded React app (Tailwind v4 via @tailwindcss/vite)
index.html
vite.config.js          # App only - the CLI does not use this file
public/                 # App public assets
dist/web/               # Production output (gitignored)
```

## Deploy to the VPS

A GitHub release publishes the Docker image `shellui/playground` to Docker Hub. The VPS runs that image in Coolify. Caddy serves it at playground.shellui.com. The container listens on port 8080.
