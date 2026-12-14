# syntax=docker/dockerfile:1

# Node 26 no longer bundles corepack, so it is installed first.
FROM --platform=$BUILDPLATFORM node:26.13.1-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS build

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV HUSKY=0
RUN rm -f /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && npm install -g corepack@0.34.0 --no-fund --no-audit \
 && corepack enable

WORKDIR /src

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Empty company, admin, and files values keep the starter. A release sets them.
ARG SHELLUI_IDENTITY_URL=https://id.eu.shellui.com
ARG SHELLUI_COMPANY_ID=
ARG SHELLUI_ADMIN_URL=
ARG FILES_URL=
ARG SHELLUI_ALLOWED_HOSTS=

ENV SHELLUI_IDENTITY_URL=$SHELLUI_IDENTITY_URL \
    SHELLUI_COMPANY_ID=$SHELLUI_COMPANY_ID \
    SHELLUI_ADMIN_URL=$SHELLUI_ADMIN_URL \
    FILES_URL=$FILES_URL \
    SHELLUI_ALLOWED_HOSTS=$SHELLUI_ALLOWED_HOSTS \
    DOTENV_CONFIG_PATH=.env.prod \
    PLAYGROUND_APP_URL=/app

RUN pnpm build \
 && if [ -n "$SHELLUI_COMPANY_ID$SHELLUI_ADMIN_URL$FILES_URL" ]; then \
      node tools/config/check-hosted-config.mjs env \
      && node tools/config/check-hosted-config.mjs dist; \
    fi \
 && node docker/write-security-headers.mjs dist/web/shellui.config.json dist/security-headers.conf \
 && find dist/web -name '*.map' -delete \
 && printf 'hidden\n' > dist/web/.hidden \
 && mkdir -p dist/web/.well-known \
 && printf 'ok\n' > dist/web/.well-known/security.txt \
 && mkdir -p /opt/shellui-auth-bff \
 && cp -L node_modules/@shellui/cli/src/utils/auth-bff-plugin.js /opt/shellui-auth-bff/auth-bff-plugin.js \
 && cp -L node_modules/@shellui/cli/src/utils/csp.js /opt/shellui-auth-bff/csp.js \
 && printf '%s\n' '{"type":"module"}' > /opt/shellui-auth-bff/package.json

# nginx (uid 101) on port 8080. Node serves the auth host on 127.0.0.1:8090.
FROM nginxinc/nginx-unprivileged:1.31-alpine-slim@sha256:a8cb0f33d51fa107c96fd2bd3a71aaf564ec131e9d2bdf8700944f0ed8b170d7

USER root
RUN apk add --no-cache nodejs ca-certificates
USER nginx

ENV SHELLUI_BFF_SECURE_COOKIE=1 \
    SHELLUI_CONFIG_PATH=/usr/share/nginx/html/shellui.config.json

ENV SHELLUI_ACCESS_LOG_SYSLOG_TAG=playground

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY docker/45-shellui-access-log.sh /docker-entrypoint.d/45-shellui-access-log.sh
COPY docker/50-shellui-auth-bff.sh /docker-entrypoint.d/50-shellui-auth-bff.sh

USER root
COPY --chown=root:root docker/auth-bff-server.mjs /opt/shellui-auth-bff/server.mjs
COPY --chown=root:root docker/supervise-auth-bff.sh /opt/shellui-auth-bff/supervise.sh
COPY --from=build --chown=root:root /opt/shellui-auth-bff/auth-bff-plugin.js /opt/shellui-auth-bff/auth-bff-plugin.js
COPY --from=build --chown=root:root /opt/shellui-auth-bff/csp.js /opt/shellui-auth-bff/csp.js
COPY --from=build --chown=root:root /opt/shellui-auth-bff/package.json /opt/shellui-auth-bff/package.json
RUN chown root:root /opt/shellui-auth-bff \
 && chmod 755 /opt/shellui-auth-bff /opt/shellui-auth-bff/supervise.sh \
    /docker-entrypoint.d/45-shellui-access-log.sh /docker-entrypoint.d/50-shellui-auth-bff.sh \
 && chmod 644 /opt/shellui-auth-bff/server.mjs /opt/shellui-auth-bff/auth-bff-plugin.js \
    /opt/shellui-auth-bff/csp.js /opt/shellui-auth-bff/package.json \
 && { grep -q '^error_log' /etc/nginx/nginx.conf \
      && [ "$(grep -c '^error_log' /etc/nginx/nginx.conf)" = 1 ] \
      || { echo 'expected exactly one error_log in /etc/nginx/nginx.conf' >&2; \
           grep -n 'error_log' /etc/nginx/nginx.conf >&2 || true; exit 1; }; } \
 && sed -i 's|^error_log[[:space:]].*|include /tmp/shellui-error-log.conf;|' /etc/nginx/nginx.conf \
 && grep -q '^include /tmp/shellui-error-log.conf;$' /etc/nginx/nginx.conf \
 && ! grep -q '^error_log' /etc/nginx/nginx.conf \
 && printf '%s\n' 'access_log /dev/stdout shellui_access;' > /tmp/shellui-access-log.conf \
 && printf '%s\n' 'error_log stderr crit;' > /tmp/shellui-error-log.conf \
 && chown 101:101 /tmp/shellui-access-log.conf /tmp/shellui-error-log.conf \
 && chmod 644 /tmp/shellui-access-log.conf /tmp/shellui-error-log.conf
USER nginx

COPY --from=build --chown=101:101 /src/dist/web /usr/share/nginx/html

RUN nginx -t

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "Promise.all([fetch('http://127.0.0.1:8080/health'),fetch('http://127.0.0.1:8080/api/auth/session').then((r)=>r.json())]).then(([health, session])=>{if(!health.ok||session.ready!==true)process.exit(1)}).catch(()=>process.exit(1))"
