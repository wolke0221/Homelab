# Jarvis v3

> Persönlicher KI-Assistent als Home-Assistant-Addon — Telegram-Bot, Web-Dashboard, eigener MCP-Server, mehrschichtiges Tier-Berechtigungssystem mit Human-in-the-Loop-Bestätigung über Telegram-Inline-Buttons.

**TL;DR (EN):** A personal AI assistant — Node.js + better-sqlite3, Telegram + web interface, runs as a Home Assistant add-on. Built around Anthropic's Claude Code SDK with a custom MCP memory server, a 5-tier permission system with night-time lockout, Telegram-based human-in-the-loop confirmations for destructive actions, and skill prompts as plain Markdown files.

---

## Inhalt

- [Vision](#vision)
- [Architektur](#architektur)
- [Tier-Berechtigungssystem](#tier-berechtigungssystem)
- [Human-in-the-Loop via Telegram](#human-in-the-loop-via-telegram)
- [Web-Dashboard](#web-dashboard)
- [Memory-System (3 Schichten)](#memory-system-3-schichten)
- [Eigener MCP-Server](#eigener-mcp-server)
- [Skills](#skills)
- [Cron-System & Token-Budget](#cron-system--token-budget)
- [Defense-in-Depth Übersicht](#defense-in-depth-übersicht)
- [Tech-Stack](#tech-stack)
- [Repo-Layout](#repo-layout)
- [Lokales Setup](#lokales-setup)
- [Status](#status)

---

## Vision

Ein KI-Assistent, der **mich kennt** — Routinen, Smart Home, Vorlieben — und nicht bei jedem Restart neu lernen muss. Plattform-unabhängig konzipiert: der Bot weiß weder *wer* mit ihm spricht noch *wie* (Telegram, Web, später App / Voice). Die Interface-Schicht übersetzt zwischen Kanal und Core.

Treiber waren weniger „Chatbot bauen" als die spannenderen Patterns rundherum: **Berechtigungs-Stufen mit Nachtsperre, Tool-Masking pro Skill, persistente Memory über einen selbstgebauten MCP-Server, Cron-getriebene proaktive Aktionen, Telegram-Bestätigung bei zerstörerischen Aktionen.**

---

## Architektur

```
┌──────────────────────────────────────────────────────┐
│  INTERFACES   Telegram │ Web-Dashboard │ (App, Voice)│
└─────────────────────────┬────────────────────────────┘
                          ▼
┌──────────────────────────────────────────────────────┐
│  API-LAYER   Express, REST + SSE für Live-Logs       │
└─────────────────────────┬────────────────────────────┘
                          ▼
┌──────────────────────────────────────────────────────┐
│  CORE                                                │
│  ┌───────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ Intent    │→ │ Tier-Check   │→ │ Executor     │   │
│  │ Router    │  │ + Approval   │  │ (Claude SDK) │   │
│  └───────────┘  └──────────────┘  └──────────────┘   │
│        ↑              ↓                  ↓           │
│  ┌───────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ Skill-    │  │ Action-Log   │  │ Memory-Mgr   │   │
│  │ Loader    │  │ + Incidents  │  │ (3-Schicht)  │   │
│  └───────────┘  └──────────────┘  └──────────────┘   │
│  ┌───────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ Cron-     │  │ Tool-Mask    │  │ Token-       │   │
│  │ Scheduler │  │ + Guardrails │  │ Tracker      │   │
│  └───────────┘  └──────────────┘  └──────────────┘   │
└─────────────────────────┬────────────────────────────┘
                          ▼
┌──────────────────────────────────────────────────────┐
│  MCP-INTEGRATIONEN                                   │
│  Home Assistant │ Spotify │ jarvis-memory (eigener)  │
└──────────────────────────────────────────────────────┘
```

---

## Tier-Berechtigungssystem

Jeder Tool-Aufruf wird in **fünf Sicherheitsstufen** klassifiziert (`src/core/tier-check.js`). Vor jedem Skill-Run prüft der Tier-Check, ob alle vorgesehenen Tools zur aktuellen Stunde überhaupt erlaubt sind:

| Tier | Verhalten | Beispiele |
|------|-----------|-----------|
| **T0** Read-only | Auto-Allow, kein Logging | `ha_get_state`, `spotify__getNowPlaying`, `core_memory_read` |
| **T1** Everyday | Auto-Allow + Action-Log | `ha_call_service` (Licht/Heizung), `spotify__playMusic`, `db_write` |
| **T2** Config | Tagsüber Auto-Allow, **Nachts (23–07 Uhr) blockiert** → Approval | `ha_config_set_automation`, `ha_config_set_script` |
| **T3** Destructive | **Immer Approval erforderlich** über Telegram | `ha_config_remove_automation`, `media_delete` |
| **T4** Critical | **Komplett gesperrt — keine Approval möglich** | `ha_backup_create`, `ha_backup_restore` |

```javascript
// src/core/tier-check.js
case 2:
  if (isNight) {
    decision = { allowed: false, reason: 'T2: Nachtsperre (23-07)', needsApproval: true };
  } else {
    decision = { allowed: true, reason: 'T2: auto-allow (Tag)', needsApproval: false };
  }
```

**Skill-Tier wird automatisch berechnet**: `calcMaxTier(tools)` durchsucht die zugewiesenen Tools, expandiert Wildcards (`mcp__homeassistant__*`) und gibt den höchsten gefundenen Tier zurück. Wer einen Skill mit Lösch-Tools baut, bekommt automatisch T3.

**Jede Entscheidung landet im Action-Log** (`action_log`-Tabelle) — `tool`, `tier`, `decision` (`allowed`/`pending`/`denied`), `approved_by`, `latency_ms`. Audit-fähig.

---

## Human-in-the-Loop via Telegram

T3-Aktionen werden **niemals automatisch ausgeführt**. Stattdessen schickt der Bot eine Bestätigungs-Nachricht mit Inline-Buttons:

```javascript
// src/interfaces/telegram.js
const keyboard = {
  reply_markup: {
    inline_keyboard: [[
      { text: 'Erlauben',  callback_data: `approve:${approvalId}` },
      { text: 'Ablehnen',  callback_data: `deny:${approvalId}` },
    ]],
  },
  parse_mode: 'MarkdownV2',
};

const TIMEOUT_MS = 60000; // 60 Sekunden — sonst Auto-Deny
```

**Flow:**

1. Skill matched, Tier-Check ergibt T3 (oder T2 nachts)
2. Telegram-Nachricht mit Skill-Name, gekürzter User-Nachricht und zwei Buttons
3. State (`pendingApprovals: Map<approvalId, …>`) hält das `Promise<{approved}>` offen
4. User klickt → Callback-Handler löst das Promise auf, Bot editiert die Nachricht in-place zu „Genehmigt" / „Abgelehnt"
5. Timeout 60s → Auto-Deny, Promise wird mit `{ approved: false }` aufgelöst

**Hybrid-Bestätigung beim Skill-Builder:** Der `skill-builder`-Skill lässt Claude einen neuen Skill *entwerfen*, präsentiert dem User eine Vorschau (Name, Beschreibung, Tools, automatisch berechneter Tier) und erstellt erst nach „Erstellen"-Klick die Datei. Timeout hier 120s, weil die User vor der Entscheidung den Vorschlag lesen.

**Web-Interface kann T3 nicht ausführen** — es gibt keinen Approval-Kanal über Web. Alle T3-Skills schlagen mit `403 Forbidden` fehl und verweisen auf Telegram. Bewusste Designentscheidung: nur ein Bestätigungskanal, der eindeutig dem Eigentümer zuzuordnen ist.

**Heart-Reaction als Memory-Trigger:** Setzt der User eine ❤️-Reaktion auf eine Bot-Antwort, wird diese mit hoher Salience (0.8) in die Facts-Tabelle gespeichert. Stilles, kontextfreies Speichern ohne extra Kommando.

---

## Web-Dashboard

Express-API + Single-Page-App (`src/interfaces/web.js`, `src/interfaces/public/`) — Bearer-Token-geschützt, **acht Tabs**:

| Tab | Inhalt |
|-----|--------|
| **Status** | Uptime, geladene Skills, heutige Calls, Token-Budget %, aktive Crons |
| **Chat** | Browser-Chat mit Skill-Erkennung; T3+ wird mit „Bitte über Telegram" abgewiesen |
| **Skills** | Alle Skills, Tool-Masking-Editor, automatische Tier-Berechnung beim Speichern |
| **Crons** | Cron-CRUD, Edit-Schedule, Manual-Trigger, Run-Verlauf |
| **Memory** | Drei Sub-Tabs: Core (`persona`/`user`/`context` editierbar), Recall (FTS-Suche), Facts (Salience-Balken, Delete) |
| **Tokens** | Heute (Input/Output/Cache), 7-Tage-Balkendiagramm |
| **Security** | Tier-Übersicht, Tool-Masking je Skill, Action-Log filterbar, Incidents |
| **Logs** | SSE Live-Stream, Filter (`ALL`/`WARN`/`ERROR`), Suche, Pause/Resume |

Dark/Light-Theme, Persistierung in `localStorage`. Komplett dependency-frei im Frontend (kein React/Vue) — pures HTML/CSS/JS.

API-Endpoints: `/health`, `/status`, `/chat`, `/skills` (GET/PUT), `/memory/{core,recall,facts}` (CRUD), `/tokens`, `/actions`, `/crons` (CRUD + Trigger), `/tools` (GET/PUT), `/logs/stream` (SSE), `/restart`.

---

## Memory-System (3 Schichten)

Inspiriert vom MemGPT-Ansatz, aber dependency-frei in eigenem Code (`src/core/memory.js`):

### Core Memory (immer im Prompt)
Drei Blöcke `persona` / `user` / `context`, je max. 500 Zeichen, in jeder Anfrage als System-Prompt-Teil mitgegeben. Bot kann sie selbst über das Tool `core_memory_update` editieren.

### Recall (durchsuchbare Chat-Historie)
Vollständige Konversationen in `conversations`-Tabelle, `conversations_fts` (SQLite FTS5) für Volltext-Suche. Die letzten 4 Messages werden bei jedem Request automatisch in den Prompt injiziert (mit Pollution-Filtering: skill-builder-Antworten werden ausgeschlossen).

### Archival / Facts (Langzeitgedächtnis)
Strukturierte Fakten in `facts`-Tabelle: `category`, `key`, `value`, `source`, `salience` (0.0–1.0). **Salience-Decay**: ein nächtlicher Cron multipliziert Salience mit 0.95 — alte Erinnerungen verblassen, häufig referenzierte bleiben. Niedrig-Salience wird gelöscht (außer `source = 'user_said'`).

Kategorien werden ad-hoc vergeben: `musik_favorit`, `fpv_spot`, `notiz`, `idee`, `todo`, `wichtig`, `saved` (Heart-Reaction).

---

## Eigener MCP-Server

`src/mcp/server.js` ist ein eigenständiger **stdio-MCP-Server**, der von Claude über `.mcp.json` gespawnt wird. Stellt 8 Tools bereit, die Claude direkt aufrufen kann:

| Tool | Zweck |
|------|-------|
| `core_memory_read` / `core_memory_update` | Persona/User/Context-Blöcke |
| `recall_search` | Volltext-Suche in der Chat-Historie |
| `db_query` / `db_write` | Facts-Tabelle (Langzeitgedächtnis) |
| `media_search` / `media_list` | Gespeicherte Fotos / PDFs durchsuchen |
| `media_send` | Marker `[MEDIA_SEND:id]` in Antwort → wird vor Telegram-Versand erkannt und Datei gesendet |

Schemas via `zod`. SQLite-DB wird mit dem Hauptprozess geteilt (WAL-Modus, `busy_timeout`).

`.mcp.json` konfiguriert drei MCP-Server in einem: **eigener jarvis-memory-Server** + Spotify + Home Assistant. Claude CLI lädt das automatisch.

---

## Skills

15 Skills als Markdown-Dateien mit YAML-Frontmatter (`src/skills/*.md`). Neuer Skill = neue `.md` + ggf. Eintrag in `skills-tools.json`. Kein Code-Change.

```markdown
---
name: spotify
description: Musik-Steuerung
keywords: [musik, song, lied, playlist]
model: sonnet
maxTurns: 5
tier: 1
tools: [mcp__spotify__*, db_write, db_query]
---
Du steuerst Spotify…
```

Auswahl:

| Skill | Tier | Highlights |
|-------|:---:|-----------|
| `home-control` | 1 | Smart-Home-Steuerung — granulare HA-Tools, kein Wildcard |
| `spotify` | 1 | Musik-Steuerung, speichert Favoriten in Facts-DB |
| `home-check` | 1 | Zigbee-Batterien, unavailable Entities, Logbook-Anomalien |
| `newsletter` | 1 | Morgen-/Abendbrief, **PDF-Output via pdfkit, automatisch via Cron** |
| `report-aggregation` | 1 | Aggregiert frühere Newsletter via `recall_search` zu Wochen-/Monatsbericht |
| `deep-research` | 1 | Tiefenrecherche mit `opus`-Modell, 15 max-turns, 300s Timeout |
| `notes` | 0 | Notizen / Ideen / Todos in Facts speichern |
| `fpv` | 1 | FPV-Drohnen-Spots, Luftraum-Check, Spot-Speicher |
| `admin` | **3** | HA-Config (Automationen, Scripts, Helper) — **Approval erforderlich** |
| `media` | **3** | Medien löschen — **Approval erforderlich** |
| `skill-builder` | **3** | Claude entwirft Skill, User bestätigt — automatische Tier-Berechnung |
| `general` | 0 | Fallback wenn kein Keyword matched |

**Intent-Routing** (`src/core/intent-router.js`): Keyword-Scoring mit Multi-Word-Boost (Phrasen wie „erstelle automation" zählen 3 Punkte statt 1, schlagen Single-Word-Matches), Umlaut-Normalisierung (ä→ae) für Eingabe-Toleranz. Tie-Breaker: höherer Tier gewinnt (= spezifischer = restriktiver).

---

## Cron-System & Token-Budget

`src/core/cron.js` + `cron-config.json` — Jobs sind config-driven. Beispiele:

| Job | Schedule | Was |
|-----|----------|------|
| `morgenbrief` | `0 7 * * *` | Newsletter-Skill → PDF → Telegram |
| `abendbrief` | `0 21 * * *` | Newsletter (Tagesausklang) |
| `memory_librarian` | `0 3 * * *` | Aggregiert User-Chats des Tages zu Facts |
| `db_backup` | `0 4 * * *` | SQL-Dump |
| `health_report` | `0 20 * * 0` | Wochen-Status → Telegram |
| `credential_sync` | `*/30 * * * *` | Claude-OAuth-Credentials vom Terminal-Addon synchronisieren |

**Token-Budget-Wächter**: Vor jedem Cron-Lauf wird das Tages-Budget geprüft (`token-tracker.js`):

- bei **80 %** Verbrauch → Warning-Log
- bei **90 %** → **Crons werden automatisch übersprungen** (`pauseCrons: true`), Telegram bleibt verfügbar

Verhindert, dass ein Bug am Newsletter-Skill um 7 Uhr das Tagesbudget aufzehrt und der User den Rest des Tages keinen funktionierenden Bot mehr hat.

---

## Defense-in-Depth Übersicht

Mehrere unabhängige Schutzschichten — jede einzelne genügt nicht, aber zusammen sind sie robust:

1. **Tool-Masking pro Skill** (`skills-tools.json`) — Skill bekommt nur seine erlaubten Tools, kein Wildcard für sensitive Skills
2. **Pre-Check Tier** im Telegram-Handler — T3/T2-Nacht blockiert *vor* dem Claude-Call
3. **Runtime-Filter** im Executor — `canUseTool()` filtert pro Tool, falls trotzdem ein höher-Tier-Tool durchschlüpft
4. **Approval-Buttons** für T3 — kein Auto-Run zerstörerischer Aktionen
5. **Nachtsperre** für T2 (23–07 Uhr) — defense gegen Bugs/Halluzinationen während Schlafzeit
6. **Web-Block** — keine T3-Aktionen über Web-Dashboard, nur Telegram
7. **Cron-Filter** — T3/T4 werden aus Cron-Tools entfernt, *bevor* der Job startet
8. **Web+Write-Isolation** im Executor — sobald `WebSearch`/`WebFetch` in den Tools sind, werden `db_write`/`core_memory_update` *automatisch* entfernt:

   ```javascript
   // src/core/executor.js
   const WEB_TOOLS = ['WebSearch', 'WebFetch'];
   const WRITE_TOOLS = ['mcp__jarvis-memory__db_write',
                       'mcp__jarvis-memory__core_memory_update'];
   if (hasWebAccess) {
     effectiveTools = effectiveTools.filter(t => !WRITE_TOOLS.includes(t));
   }
   ```
   Schutz gegen indirekte Prompt-Injection: ein bösartiger Web-Inhalt kann den Bot *anweisen*, etwas in die Memory zu schreiben — die Tools sind dann aber bereits weg.

9. **Output-Sanitizer** (`src/core/guardrails.js`) — vor dem Telegram-Versand werden bekannte Secret-Pattern (API-Keys, Bearer-Tokens, JWTs) und interne Pfade redigiert
10. **Audit-Trail** — `action_log`, `incidents`, `cron_log`, `token_usage` — vollständige Nachverfolgung jeder Entscheidung

---

## Tech-Stack

| Schicht | Tools |
|---------|-------|
| Runtime | Node.js 22+, ES Modules, Alpine-Container |
| LLM | Claude (Sonnet/Haiku/Opus) via Claude Code SDK, OAuth (kein API-Key) |
| Persistenz | SQLite mit `better-sqlite3`, FTS5, WAL |
| Tooling | Model Context Protocol — eigener Server + Spotify + Home Assistant |
| Web | Express, Server-Sent Events |
| Telegram | `node-telegram-bot-api` (Long-Polling) |
| PDF | `pdfkit` (Newsletter-Output) |
| Cron | `node-cron` mit Europe/Berlin-Timezone |
| Tests | Node Built-in Test-Runner (`node --test`), 4 Suites |
| Deployment | Home Assistant Add-on (eigener Dockerfile) |

---

## Repo-Layout

```
src/
  core/         tier-check, executor, intent-router, memory, cron,
                tool-masking, guardrails, token-tracker, error-handler
  interfaces/   telegram.js, web.js, public/ (HTML/CSS/JS Dashboard)
  mcp/          server.js — eigener MCP-Server (8 Tools)
  skills/       15 Markdown-Skills + skills-tools.json (Tool-Masking)
addon/          Dockerfile, run.sh, config.yaml — HA-Add-on-Setup
db/migrations/  Initial-Schema (14 Tabellen + FTS-Trigger)
```

ca. 5.200 LOC JavaScript + 500 LOC Tests.

---

## Lokales Setup

```bash
cp .env.example .env                              # Google API Key (optional, für Web-Search)
cp jarvis.config.example.yaml jarvis.config.yaml  # Telegram-Token, Owner-IDs
npm install
npm test                                          # Test-Suite läuft (4 Suites)
npm start
```

Voller Stack als Home-Assistant-Addon (mit Auto-Start, Credential-Sync, MCP-Server-Spawning): siehe `addon/INSTALL.md`.

Optional konfigurierbar via Env-Variablen: `JARVIS_DB_PATH`, `CLAUDE_CREDENTIAL_SOURCE`, `CLAUDE_CREDENTIAL_TARGET`, `JARVIS_DIR` — jeweils mit sinnvollen Defaults.

---

## Status

**13 von 13 Phasen abgeschlossen** (siehe Build-Plan im Original-Repo). Im täglichen Einsatz:

- ✓ Phase 0–4: Setup, DB, Memory, Claude-Anbindung, Intent-Routing
- ✓ Phase 5: Telegram-Bot (Long-Polling, PDF-Versand, Voice-Empfang)
- ✓ Phase 6: Tier-System mit Approval-Flows
- ✓ Phase 7: Web-Dashboard (8 Tabs, SSE, Memory-Editor)
- ✓ Phase 8: Cron-Jobs (Morgenbrief, Wochenbericht, Health-Report)
- ✓ Phase 9: Error-Handling (MCP-Recovery, Auth-Refresh, graceful degradation)
- ✓ Phase 10: HA-Add-on Packaging
- ✓ Phase 11: Migration v1→v3, Kurzzeit-Gedächtnis-Feinschliff
- ✓ Phase 12: OAuth-Auto-Refresh
- ✓ Phase 13: Skill-Self-Building mit User-Bestätigung

Offen: Voice (OGG → STT → Antwort → TTS → OGG) — wartet auf lokales Whisper / Piper.

---

## Was bewusst NICHT im Repo ist

Aus Datenschutz- und Sicherheitsgründen sind nicht enthalten:

- `.env` (Google API Key) — Beispiel: `.env.example`
- `jarvis.config.yaml` (Telegram-Token, Owner-IDs) — Beispiel: `jarvis.config.example.yaml`
- `.mcp.json` (MCP-Server-Tokens)
- `db/jarvis.db*` (Live-DB mit Chat-Historie und Facts)
- `db/backup-*.sql` (DB-Dumps)
- `media/` (gespeicherte Fotos / Dokumente / Audio)
- `logs/` (Runtime-Logs)

---

## Lizenz

Personal Project — nicht zur Weiterverwendung freigegeben. Code-Einblick auf Anfrage gerne.
