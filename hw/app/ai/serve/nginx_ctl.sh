#!/usr/bin/env bash
# Render and run the StormEye NGINX configs (track B). Port 8080, logs in /root/hw/results/serving/.
# usage: nginx_ctl.sh render              write nginx.conf · nginx_c1.conf · nginx_c2.conf to ~/hw/results/serving/
#        nginx_ctl.sh use c1|c2|c3        render (if needed), point NGINX at that file, start or reload (no log rotation)
#        nginx_ctl.sh stop | status
# env:   STUDENT_TAG=hw-2b-<nonce6> (required) · AI_API_KEY (required; written only to ~/hw/private/nginx_auth.conf)
set -euo pipefail
HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SERVING="${HW_RESULTS:-$HOME/hw/results}/serving"
PRIVATE="$HOME/hw/private"
ACTIVE="$HOME/hw/run/nginx_active.conf"   # symlink -> the rendered config in use; NGINX always runs with -c $ACTIVE
NGINX_BIN="${NGINX_BIN:-nginx}"

conf_name() { case "$1" in c1) echo nginx_c1.conf ;; c2) echo nginx_c2.conf ;; c3) echo nginx.conf ;; *) echo "mode c1|c2|c3" >&2; exit 2 ;; esac; }

render() {
  [[ "${STUDENT_TAG:-}" =~ ^hw-2b-[a-z0-9]{6}$ ]] || { echo "set STUDENT_TAG=hw-2b-<nonce6> (got '${STUDENT_TAG:-}')" >&2; exit 1; }
  [[ -n "${AI_API_KEY:-}" && "${AI_API_KEY}" =~ ^[A-Za-z0-9._~+/=-]+$ ]] || { echo "set AI_API_KEY (letters, digits, ._~+/=-)" >&2; exit 1; }
  [[ "$SERVING" == /root/hw/results/serving ]] || echo "warning: log paths in the configs are /root/hw/results/serving (spec); results dir is $SERVING" >&2
  mkdir -p "$SERVING" "$(dirname "$ACTIVE")"
  ( umask 077; mkdir -p "$PRIVATE"
    printf 'map $http_authorization $valid_bearer {\n    default 0;\n    "Bearer %s" 1;\n}\n' "$AI_API_KEY" > "$PRIVATE/nginx_auth.conf.tmp"
    mv "$PRIVATE/nginx_auth.conf.tmp" "$PRIVATE/nginx_auth.conf" )
  local f
  for f in nginx.conf nginx_c1.conf nginx_c2.conf; do
    sed "s/hw-2b-<nonce6>/${STUDENT_TAG}/g" "$HERE/$f" > "$SERVING/$f.tmp"
    if [[ -f "$SERVING/$f" ]] && cmp -s "$SERVING/$f.tmp" "$SERVING/$f"; then rm "$SERVING/$f.tmp"; else mv "$SERVING/$f.tmp" "$SERVING/$f"; fi
  done
  grep -q "|${STUDENT_TAG}';" "$SERVING/nginx.conf"
}

running() { [[ -s /run/nginx.pid ]] && kill -0 "$(cat /run/nginx.pid)" 2>/dev/null; }

case "${1:-}" in
  render) render; ls -l "$SERVING"/nginx*.conf ;;
  use)
    name="$(conf_name "${2:-}")"; render
    ln -sfn "$SERVING/$name" "$ACTIVE"
    "$NGINX_BIN" -t -c "$ACTIVE"
    if running; then "$NGINX_BIN" -c "$ACTIVE" -s reload; sleep 1; echo "nginx reloaded with $name"
    else "$NGINX_BIN" -c "$ACTIVE"; sleep 1; echo "nginx started with $name"; fi
    echo "${2}" > "$HOME/hw/run/nginx_mode" ;;
  stop) if running; then "$NGINX_BIN" -c "$ACTIVE" -s quit; echo "nginx stopped"; else echo "nginx not running"; fi ;;
  status) if running; then echo "nginx up: $(readlink "$ACTIVE")"; else echo "nginx down"; fi ;;
  *) sed -n '2,6p' "$0"; exit 2 ;;
esac
