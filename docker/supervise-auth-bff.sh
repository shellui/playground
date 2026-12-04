#!/bin/sh
# Keep the Shellui auth host running. A crash restarts it. Five exits in a row,
# each within 10 seconds, stop the container so the platform restarts it.
set -u

fails=0
while :; do
  started=$(date +%s)
  node /opt/shellui-auth-bff/server.mjs
  code=$?
  now=$(date +%s)
  echo "shellui: auth host exited with status ${code}" >&2
  if [ $((now - started)) -lt 10 ]; then
    fails=$((fails + 1))
  else
    fails=0
  fi
  if [ "$fails" -ge 5 ]; then
    echo "shellui: auth host keeps crashing, stopping the container" >&2
    kill -TERM 1
    exit 1
  fi
  sleep 1
done
