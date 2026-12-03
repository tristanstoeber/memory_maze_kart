#!/usr/bin/env bash
# Serve the game locally. ES modules need http://, not file://.
set -euo pipefail
PORT="${1:-8766}"
cd "$(dirname "${BASH_SOURCE[0]}")/web"
echo "Memory Maze Kart  ->  http://localhost:$PORT/"
exec python3 -m http.server "$PORT" --bind 127.0.0.1
