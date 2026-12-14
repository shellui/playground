#!/bin/sh
# Picks where nginx writes the access log. Set SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS
# (host:port, UDP) to send it to the log collector. Without it, the log goes to
# stdout. Either way the visitor IP is already truncated by nginx.conf.
set -eu

out=/tmp/shellui-access-log.conf
address="${SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS:-}"
tag="${SHELLUI_ACCESS_LOG_SYSLOG_TAG:-shellui_site}"

case "$tag" in
  *[!A-Za-z0-9_]*) echo "SHELLUI_ACCESS_LOG_SYSLOG_TAG must be letters, digits and underscores" >&2; exit 1 ;;
esac

if [ -z "$address" ]; then
  printf 'access_log /dev/stdout shellui_access;\n' > "$out"
else
  case "$address" in
    *[!A-Za-z0-9.:_-]*) echo "SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS must be host:port" >&2; exit 1 ;;
  esac
  printf 'access_log syslog:server=%s,tag=%s shellui_access;\n' "$address" "$tag" > "$out"
fi
