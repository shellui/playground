#!/bin/sh
# Start the Shellui auth host before nginx. The supervisor restarts it after a crash.
set -eu

nohup /opt/shellui-auth-bff/supervise.sh >/proc/1/fd/1 2>/proc/1/fd/2 &
pid=$!

ready() {
  node -e "fetch('http://127.0.0.1:8090/api/auth/session').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
}

i=0
while [ "$i" -lt 50 ]; do
  if ready; then
    exit 0
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "shellui: auth host supervisor exited before the host was ready" >&2
    exit 1
  fi
  i=$((i + 1))
  sleep 0.2
done

echo "shellui: auth host did not answer on 127.0.0.1:8090" >&2
exit 1
