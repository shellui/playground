#!/bin/sh
# Picks where nginx writes logs. Set SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS
# (host:port, UDP) to send the access log and the error log to the collector.
# The error log uses the same tag at level warn, and stderr gets no error log.
# Without the address, the access log goes to stdout and the error log goes
# to stderr at crit. The access log IP is already truncated by nginx.conf.
set -eu

access_out=/tmp/shellui-access-log.conf
error_out=/tmp/shellui-error-log.conf
address="${SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS:-}"
tag="${SHELLUI_ACCESS_LOG_SYSLOG_TAG:-shellui_site}"

case "$tag" in
  *[!A-Za-z0-9_]*) echo "SHELLUI_ACCESS_LOG_SYSLOG_TAG must be letters, digits and underscores" >&2; exit 1 ;;
esac

if [ -z "$address" ]; then
  printf 'access_log /dev/stdout shellui_access;\n' > "$access_out"
  printf 'error_log stderr crit;\n' > "$error_out"
else
  case "$address" in
    *[!A-Za-z0-9.:_-]*) echo "SHELLUI_ACCESS_LOG_SYSLOG_ADDRESS must be host:port" >&2; exit 1 ;;
  esac
  printf 'access_log syslog:server=%s,tag=%s shellui_access;\n' "$address" "$tag" > "$access_out"
  # A file log is required. Without one, nginx also opens the image error log,
  # and that path is a symlink to stderr. /dev/null at emerg keeps the copy off.
  printf 'error_log syslog:server=%s,tag=%s warn;\nerror_log /dev/null emerg;\n' "$address" "$tag" > "$error_out"
fi
