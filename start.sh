#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT_DIR/.tmp"
PID_DIR="$LOG_DIR"
FOLLOW_LOGS="${1:-}"
mkdir -p "$LOG_DIR"

start_service() {
  nohup bash -lc "
    cd '$ROOT_DIR/service'
    exec stdbuf -oL -eL conda run -n IRIS311 python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
  " > "$LOG_DIR/service.log" 2>&1 & 
  echo $! > "$PID_DIR/service.pid"
}

start_website() {
  nohup bash -lc "
    cd '$ROOT_DIR/website'
    exec stdbuf -oL -eL npm run dev -- --host 0.0.0.0
  " > "$LOG_DIR/website.log" 2>&1 & 
  echo $! > "$PID_DIR/website.pid"
}

start_service
start_website

echo "[IRIS] Frontend and backend started."
echo "[IRIS] Service log: $LOG_DIR/service.log"
echo "[IRIS] Website log: $LOG_DIR/website.log"

if [[ "$FOLLOW_LOGS" == "--follow" ]]; then
  echo "[IRIS] Following logs. Press Ctrl+C to stop viewing logs."
  tail -f "$LOG_DIR/service.log" "$LOG_DIR/website.log"
fi