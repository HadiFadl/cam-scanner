#!/usr/bin/env bash
# Run inside an isolated Linux network namespace with loopback only.
set -euo pipefail
tree=$(realpath "${1:-build/SmartScan}")
test "$(ls /sys/class/net | wc -l)" -eq 1 || test "$(ip -o link | wc -l)" -eq 1
ip -br address
test -z "$(ip route show default)"
test -z "$(ip -6 route show default)"
test -n "$(ip -o -4 address show dev lo)"
export SMARTSCAN_SMOKE=1
logdir=$(mktemp -d)
export XDG_CONFIG_HOME="$logdir/config" XDG_CACHE_HOME="$logdir/cache"
export DISPLAY=:87
Xvfb "$DISPLAY" -screen 0 1440x960x24 -nolisten tcp > "$logdir/display.log" 2>&1 &
display_pid=$!
trap 'kill "$display_pid"' EXIT
sleep 1
if [[ "${TRACE_STARTUP:-0}" = 1 ]]; then
  # Log connection addresses only. Never dump HTTP payloads.
  timeout 90 strace -ff -e trace=connect -o "$logdir/connect" "$tree/SmartScan" 2>"$logdir/shell.log"
  grep -h 'sa_family=AF_INET' "$logdir"/connect.* | sort -u
else
  timeout 90 "$tree/SmartScan" 2>"$logdir/shell.log"
fi
.venv/bin/python desktop/smoke.py "$tree"
