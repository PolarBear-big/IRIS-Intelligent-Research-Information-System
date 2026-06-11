#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_DIR="$ROOT_DIR/.tmp"

stop_pid() {
  local file="$1"
  if [[ -f "$file" ]]; then
    local pid
    pid="$(cat "$file")"
    kill "$pid" 2>/dev/null || true
    sleep 1
    kill -9 "$pid" 2>/dev/null || true
    rm -f "$file"
  fi
}

stop_by_pattern() {
  local pattern="$1"
  pkill -f "$pattern" 2>/dev/null || true
}

stop_by_port() {
  local port="$1"
  if command -v fuser >/dev/null 2>&1; then
    fuser -k "${port}/tcp" 2>/dev/null || true
  fi
}

stop_by_port 8000
stop_by_port 5173
stop_pid "$PID_DIR/service.pid"
stop_pid "$PID_DIR/website.pid"
stop_by_pattern "python -m uvicorn app.main:app"
stop_by_pattern "uvicorn app.main:app"
stop_by_pattern "vite --host 0.0.0.0 --port 5173"
stop_by_pattern "npm run dev -- --host 0.0.0.0 --port 5173"

echo "[IRIS] Stopped."
