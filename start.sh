#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT_DIR/.tmp"
mkdir -p "$LOG_DIR"

cd "$ROOT_DIR/service"
# nohup uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 > "$LOG_DIR/service.log" 2>&1 &
nohup conda run -n IRIS python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 > "$LOG_DIR/service.log" 2>&1 &
echo $! > "$LOG_DIR/service.pid"

cd "$ROOT_DIR/website"
nohup npm run dev -- --host 0.0.0.0 > "$LOG_DIR/website.log" 2>&1 &
echo $! > "$LOG_DIR/website.pid"

echo "[IRIS] Frontend and backend started."
