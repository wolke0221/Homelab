#!/bin/bash
set -e

JARVIS_DIR="${JARVIS_DIR:-/config/jarvis-v3}"
OPTIONS_FILE="/data/options.json"
CLAUDE_DIR="$JARVIS_DIR/.claude"

echo "[Jarvis] ══════════════════════════════════"
echo "[Jarvis] Starting Jarvis v3..."
echo "[Jarvis] ══════════════════════════════════"

# ── Read addon options ──
if [ -f "$OPTIONS_FILE" ]; then
    TELEGRAM_TOKEN=$(python3 -c "import json; d=json.load(open('$OPTIONS_FILE')); print(d.get('telegram_token',''))" 2>/dev/null || echo "")
    WEB_AUTH_TOKEN=$(python3 -c "import json; d=json.load(open('$OPTIONS_FILE')); print(d.get('web_auth_token','changeme'))" 2>/dev/null || echo "changeme")

    [ -n "$TELEGRAM_TOKEN" ] && export TELEGRAM_TOKEN
    export JARVIS_WEB_TOKEN="$WEB_AUTH_TOKEN"
fi

# ── Load .env (API keys) ──
if [ -f "$JARVIS_DIR/.env" ]; then
    set -a
    . "$JARVIS_DIR/.env"
    set +a
    echo "[Jarvis] .env geladen (GOOGLE_API_KEY=$(echo ${GOOGLE_API_KEY:+SET}))"
else
    echo "[Jarvis] WARN: $JARVIS_DIR/.env nicht gefunden"
fi

# ── Claude credentials (eigene OAuth-Session, unabhaengig vom Terminal) ──
if [ -f "$CLAUDE_DIR/.credentials.json" ]; then
    echo "[Jarvis] Claude credentials found"
    export HOME="/tmp/jarvis-home"
    mkdir -p "$HOME"
    ln -sfn "$CLAUDE_DIR" "$HOME/.claude"
    if [ -f "$CLAUDE_DIR/.claude.json" ]; then
        ln -sf "$CLAUDE_DIR/.claude.json" "$HOME/.claude.json"
    fi
else
    echo "[ERROR] Claude credentials not found!"
    echo "[ERROR] Addon braucht eigenen Login — siehe Jarvis Doku"
    exit 1
fi

# ── MCP config ──
if [ -f "/config/.mcp.json" ]; then
    echo "[Jarvis] MCP config linked"
    ln -sf /config/.mcp.json "$JARVIS_DIR/.mcp.json"
fi

# ── Self-healing: ensure node_modules ──
cd "$JARVIS_DIR"

# Platform marker — rebuild native modules when platform changes (glibc vs musl)
PLATFORM_ID="$(uname -m)-$(cat /etc/os-release 2>/dev/null | grep ^ID= | cut -d= -f2)"
PLATFORM_MARKER="node_modules/.platform-${PLATFORM_ID}"

if [ ! -d "node_modules" ] || [ ! -f "$PLATFORM_MARKER" ]; then
    NODE_ABI=$(node -e "console.log(process.versions.modules)")
    echo "[Jarvis] Installing/rebuilding for platform: $PLATFORM_ID (Node ABI: $NODE_ABI)"
    # Force clean rebuild of native modules
    rm -rf node_modules/better-sqlite3 2>/dev/null
    npm install --production 2>&1 | tail -10
    # Verify native module loads
    if ! node -e "require('better-sqlite3')" 2>/dev/null; then
        echo "[Jarvis] better-sqlite3 binary mismatch — rebuilding from source..."
        npm rebuild better-sqlite3 --build-from-source 2>&1 | tail -10
    fi
    touch "$PLATFORM_MARKER"
fi

# ── Ensure writable directories ──
mkdir -p logs media media/photos media/docs media/audio db

# ── Start Jarvis ──
echo "[Jarvis] All systems go."
exec node src/index.js
