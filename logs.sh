#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="$ROOT_DIR/.tmp"
TARGET="${1:-all}"

case "$TARGET" in
  service)
    tail -f "$LOG_DIR/service.log"
    ;;
  website)
    tail -f "$LOG_DIR/website.log"
    ;;
  all)
    tail -f "$LOG_DIR/service.log" "$LOG_DIR/website.log"
    ;;
  *)
    echo "Usage: ./logs.sh [service|website|all]"
    exit 1
    ;;
esac
