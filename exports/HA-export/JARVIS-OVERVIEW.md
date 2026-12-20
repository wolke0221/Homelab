# Jarvis v3 — Übersicht

> Erstellt: 2026-12-20 | Quelle: Live-System + Codebase-Analyse
> Zweck: Vollständige Dokumentation des bestehenden Jarvis-Prototyps für Migration

---

## 1. Zweck und Funktionsumfang

Jarvis ist ein persönlicher KI-Assistent, der als Home Assistant Addon läuft. Er verbindet Claude (Anthropic) mit dem Smart Home, Spotify und einem eigenen Gedächtnis-System.

### Was er heute konkret kann

**Kommunikation:**
- Telegram-Bot (Polling) für Textinteraktion + Datei-Empfang
- Web-Dashboard (Port 8099) mit Chat-Interface, Auth via Bearer-Token
- Medien empfangen (Fotos, Dokumente, Audio) via Telegram → automatisch in DB katalogisiert

**Smart Home:**
- Licht an/aus/dimmen, Thermostat steuern, Steckdosen schalten via HA MCP
- Sensor-Werte abfragen, Logbook lesen, Entitäten durchsuchen
- Automationen, Scripts, Helpers erstellen und ändern (Admin-Skill, T3)

**Musik:**
- Spotify steuern (Play, Pause, Skip, Suche, Queue, Playlists) via MCP
- Musik-Präferenzen im Gedächtnis speichern (geplant, DB-Tabelle vorhanden)

**Nachrichten & Recherche:**
- Morgenbrief (7:00) und Abendbrief (21:00) als PDF via Telegram
- Wochenbericht (Sonntag 21:00) — aggregiert Tagesberichte
- Web-Recherche mit Quellen, Deep Research mit mehrstufiger Suche

**Kalender:**
- Termine abfragen und eintragen via HA Local Calendar

**System:**
- Health-Checks (HA-Status, Sensoren, Token-Verbrauch)
- Memory Librarian (03:00 Uhr) — extrahiert automatisch persönliche Fakten aus Chat-History
- DB-Backup (04:00 Uhr), Log-Rotation (00:00 Uhr)
- Skill-Builder: kann sich selbst neue Skills bauen

**Weitere:**
- FPV Drohnen-Spot Finder (Web-Recherche)
- Witze erzählen
- Medien-Verwaltung (Fotos/PDFs suchen, beschreiben, senden, löschen)
- Notizen speichern

---

## 2. Architektur

### Bauweise

Jarvis v3 ist ein **Node.js HA-Addon** (lokal gebaut via Dockerfile). Er nutzt die **Claude CLI** als Backend — jede Anfrage spawnt einen Claude-CLI-Prozess mit `--output-format json`, der die Antwort generiert und dabei MCP-Tools aufrufen kann.

### Datenfluss

```mermaid
graph TD
    User[User] -->|Nachricht| TG[Telegram Bot]
    User -->|Nachricht| WEB[Web Dashboard :8099]
    
    TG --> IR[Intent Router]
    WEB --> IR
    
    IR -->|Skill-Match| SK[Skill Loader]
    SK -->|System-Prompt + Tools| EX[Executor]
    
    EX -->|spawn| CLI[Claude CLI Process]
    CLI -->|MCP calls| MCP_HA[HA MCP Server]
    CLI -->|MCP calls| MCP_MEM[Jarvis Memory MCP]
    CLI -->|MCP calls| MCP_SP[Spotify MCP Server]
    CLI -->|WebSearch/WebFetch| WEB_API[Web APIs]
    
    MCP_HA -->|REST API| HA[Home Assistant]
    MCP_MEM -->|SQLite| DB[(jarvis.db)]
    MCP_SP -->|Spotify API| SP[Spotify]
    
    CLI -->|JSON result| EX
    EX -->|Sanitize + Log| RESP[Response Handler]
    
    RESP -->|Text/PDF| TG
    RESP -->|Text| WEB
    
    CRON[Cron Scheduler] -->|Zeitgesteuert| EX
    CRON -->|PDF| PDF[PDF Generator]
    PDF -->|Telegram| TG
    
    DB -->|Core Memory| EX
    DB -->|Recall History| EX
    DB -->|Token Tracking| EX
```

### Kern-Komponenten

| Komponente | Datei | Aufgabe |
|---|---|---|
| Entry Point | `src/index.js` | Startet alle Subsysteme |
| Executor | `src/core/executor.js` | Ruft Claude CLI auf, parst JSON-Output, Auth-Recovery |
| Intent Router | `src/core/intent-router.js` | Keyword-Match → Skill-Auswahl |
| Cron | `src/core/cron.js` | Zeitgesteuerte Jobs (node-cron) |
| Memory | `src/core/memory.js` | Core Memory, Recall (FTS), Archival Decay |
| MCP Server | `src/mcp/server.js` | 8 MCP-Tools (Memory, Facts, Media) |
| Telegram | `src/interfaces/telegram.js` | Telegram Bot (Polling), Medien-Empfang |
| Web | `src/interfaces/web.js` | Express-Server, REST-API, Dashboard |
| Guardrails | `src/core/guardrails.js` | Output-Sanitization |
| Tier Check | `src/core/tier-check.js` | Tool-Zugriffskontrolle (T0–T4) |
| Tool Masking | `src/core/tool-masking.js` | Skill → erlaubte Tools Mapping |
| Error Handler | `src/core/error-handler.js` | Auth-Recovery, MCP-Crash-Recovery, Incidents |
| Token Tracker | `src/core/token-tracker.js` | Kosten- und Token-Tracking |
| PDF Generator | `src/core/pdf.js` | Newsletter → PDF Konvertierung |
| Media Manager | `src/core/media.js` | Datei-Katalogisierung und Suche |
| Config | `src/core/config.js` | YAML-Config Loader |

---

## 3. Beteiligte Dateien und Pfade

```
/config/jarvis-v3/
├── addon/
│   ├── Dockerfile          # HA Addon Image (Node 24, Claude CLI)
│   ├── run.sh              # Startup-Script (Credentials, npm rebuild, start)
│   ├── config.yaml         # Addon-Konfiguration (Ports, Optionen)
│   ├── build.yaml          # Build-Konfiguration
│   └── INSTALL.md          # Installations-Anleitung
├── config/
│   └── cron-config.json    # Cron-Job-Definitionen (Runtime)
├── db/
│   └── jarvis.db           # SQLite-Datenbank (WAL-Modus)
├── logs/
│   └── jarvis-YYYY-MM-DD.log
├── media/                  # Empfangene/generierte Dateien
├── patches/                # Security-Patches (WP1, WP2)
├── src/
│   ├── index.js            # Main Entry Point
│   ├── core/               # 16 Core-Module (siehe oben)
│   ├── interfaces/
│   │   ├── telegram.js     # Telegram-Interface
│   │   ├── web.js          # Express Web-Server + REST-API
│   │   └── public/         # Dashboard (HTML/CSS/JS)
│   ├── integrations/       # (leer — für zukünftige Erweiterungen)
│   ├── mcp/
│   │   └── server.js       # MCP Memory Server (stdio)
│   └── skills/
│       ├── *.md            # 15 Skill-Definitionen (Markdown mit YAML Frontmatter)
│       └── skills-tools.json # Skill → Tool Mapping
├── .mcp.json               # MCP-Server-Konfiguration (für Claude CLI)
├── jarvis.config.yaml      # Haupt-Konfiguration
├── jarvis.config.example.yaml
├── .env.example
├── .gitignore
├── package.json
├── ROADMAP.md
└── README.md
```

---

## 4. LLM, API, Systemprompt

### Modell-Nutzung

| Skill-Typ | Modell | Model-ID |
|---|---|---|
| Newsletter, Deep Research | Opus | claude-opus-4-6 |
| Standard (Home, Spotify, General, Admin, etc.) | Sonnet | claude-sonnet-4-6 |
| Kalender, Memory Librarian | Haiku | claude-haiku-4-5-20251001 |

### API-Methode

Claude CLI mit Pro-Abo (OAuth, nicht API-Key). Jede Anfrage spawnt `claude -p --output-format json --verbose --max-turns N --system-prompt "..." --allowedTools "..."` und sendet die Nachricht via stdin.

### Systemprompt (Aufbau, ohne Secrets)

```
Du bist Jarvis, ein persoenlicher KI-Assistent.

## Gedaechtnis
[Core Memory: persona, user, context — aus DB geladen]

## Letzter Kontext
[Letzte 2 Konversationspaare aus Recall, nur bei interaktiven Chats]

## Angehaengte Datei
[Falls Media mitgesendet: Pfad, MIME-Type, Media-ID]

Um ein gespeichertes Bild/Dokument an den User zurueckzuschicken,
schreibe [MEDIA_SEND:id] in deine Antwort.

Antworte auf Deutsch. Sei knapp und hilfreich.

## Skill: [name]
[Skill-spezifischer Prompt aus der .md-Datei]
```

### Core Memory (aktuell in DB)

| Block | Inhalt |
|---|---|
| persona | Du bist Jarvis, ein persoenlicher KI-Assistent. Kommuniziere auf Deutsch, professionell aber freundlich. |
| user | Hakan. Weitere Details werden mit der Zeit gelernt. |
| context | Laeuft auf Home Assistant OS. Zugriff auf Smart Home und Spotify via MCP. |

---

## 5. Tools und Aktionen

### Tier-System (Zugriffskontrolle)

| Tier | Risiko | Genehmigung | Beispiele |
|---|---|---|---|
| T0 | Kein Risiko | Immer erlaubt | ha_get_state, core_memory_read, searchSpotify |
| T1 | Niedriges Risiko | Immer erlaubt | ha_call_service, playMusic, pausePlayback |
| T2 | Mittleres Risiko | Erlaubt | db_write, core_memory_update |
| T3 | Hohes Risiko | Braucht Bestätigung | ha_config_set_automation, media_delete |
| T4 | Verboten | Nie erlaubt | ha_restart, Shell-Zugriff |

### Defense-in-Depth

- **Web+Write Isolation:** Skills mit WebSearch/WebFetch dürfen NICHT auf db_write/core_memory_update zugreifen (Prompt-Injection-Schutz)
- **Tool Masking:** Jeder Skill sieht nur seine erlaubten Tools (skills-tools.json)
- **Fail-Closed:** Unbekannte Tools werden blockiert, Wildcards werden gegen bekannte Tools expandiert
- **Output Sanitization:** Guardrails-Modul filtert die Claude-Antwort

### Skills und ihre Tools

| Skill | Tools |
|---|---|
| home-control | ha_get_state, ha_get_bulk_status, ha_search_entities, ha_get_overview, ha_call_service, ha_bulk_control, ha_get_logbook |
| spotify | mcp__spotify__* (alle), db_query, db_write |
| newsletter | WebSearch, WebFetch, media_search, media_list |
| general | WebSearch, WebFetch, core_memory_read, recall_search, db_query, media_search, media_list |
| admin | ha_get_state, ha_search_entities, ha_get_overview, ha_config_get/set/remove_automation/script/helper |
| calendar | ha_get_state, ha_search_entities, ha_call_service |
| media | media_search, media_list, media_send, media_delete, media_update_description |

---

## 6. Voice (Ein- und Ausgabe)

### Aktueller Stand

Voice ist **konfiguriert aber nicht aktiv implementiert**:

- **TTS:** Piper-Addon installiert, `thorsten-high` Modell in Config. Kein Code-Pfad der Piper aktuell aufruft — Jarvis antwortet nur per Text (Telegram/Web).
- **STT:** Whisper `small` in Config, aber kein Whisper-Addon installiert. Kein Code für Spracheingabe.
- **Telegram Voice:** Telegram-Interface empfängt Audio-Dateien als Media, aber transkribiert sie nicht.

### Geplant (aus Config)

```yaml
tts:
  engine: piper
  model: thorsten-high
  format: ogg
stt:
  engine: whisper
  model: small
```

Die Infrastruktur (Piper-Addon, Config-Einträge) ist da, aber der Voice-Pipeline-Code fehlt noch.

---

## 7. Gedächtnis / Kontext

### Drei Ebenen

| Ebene | Speicher | Zweck | Retention |
|---|---|---|---|
| **Core Memory** | SQLite `core_memory` | Persona, User-Profil, Kontext | Permanent, manuell aktualisierbar |
| **Recall** | SQLite `conversations` (FTS) | Chat-History, durchsuchbar | Unbegrenzt + Archival Decay |
| **Facts** | SQLite `facts` | Langzeit-Fakten (Vorlieben, Gewohnheiten, Personen) | Salience-basierter Decay |

### Core Memory (3 Blöcke)

Werden bei jeder Anfrage in den Systemprompt injiziert. Über MCP-Tool `core_memory_update` änderbar.

### Recall (Conversations)

- 580 Einträge aktuell
- Volltext-Suche (FTS5)
- Letzte 2 Konversationspaare werden als Kurzzeit-Kontext in den Prompt geladen
- Memory Librarian (03:00 Uhr Cron) scannt neue Konversationen und extrahiert persönliche Fakten → Facts-Tabelle

### Facts

- 0 Einträge aktuell (Librarian hat noch keine Facts extrahiert oder die Tabelle wurde geleert)
- Kategorien: preference, habit, info, person
- Salience-Score (0.0–1.0) für Wichtigkeit
- Archival Decay: Salience wird täglich mit 0.95 multipliziert, unter 0.1 gelöscht

### Media

- 438 Einträge (Fotos, PDFs, Dokumente)
- Gespeichert in `/config/jarvis-v3/media/`
- Durchsuchbar via media_search, sendbar via `[MEDIA_SEND:id]` Pattern

---

## 8. Kosten und Latenz

### Token-Verbrauch

| Zeitraum | Tokens | Calls | Kosten |
|---|---|---|---|
| Gesamt | 809 Calls | — | Über Pro-Abo (pauschal) |

**Hinweis:** Jarvis nutzt ein Claude Pro-Abo (kein API-Key), daher keine direkten Token-Kosten. Die Kosten sind im monatlichen Abo enthalten (~$20/Monat). Rate-Limits des Pro-Abos sind der limitierende Faktor.

### Latenz (geschätzt)

| Operation | Dauer |
|---|---|
| Einfache Antwort (Haiku) | 3–8 Sekunden |
| Standard (Sonnet) | 5–15 Sekunden |
| Newsletter (Opus + WebSearch) | 30–90 Sekunden |
| Deep Research | 2–5 Minuten |

Die Latenz kommt primär vom CLI-Spawn + API-Roundtrip. Jede Anfrage startet einen neuen Claude-CLI-Prozess.

---

## 9. Bekannte Probleme und Grenzen

### Probleme

1. **Auth-Fragilität:** OAuth-Tokens laufen ab. Automatischer Refresh funktioniert oft nicht — erfordert manuelles `claude auth login` im Terminal + Credentials-Kopie.

2. **Facts-Tabelle leer:** Der Memory Librarian läuft zwar (Cron), hat aber keine Facts extrahiert. Möglicherweise werden nur System/Cron-Nachrichten gefunden (kein User-Content).

3. **Kein Voice:** TTS/STT sind konfiguriert aber nicht implementiert. Telegram-Audio wird nicht transkribiert.

4. **CLI-Spawn pro Anfrage:** Jede Nachricht startet einen neuen Claude-CLI-Prozess. Das ist langsam und erzeugt Overhead. Kein Connection-Pooling oder Session-Reuse.

5. **MCP-Server Instabilität:** 5 Incidents wegen Auth-Fehlern. MCP-Crash-Recovery existiert (1x Retry), aber bei häufigen Crashes gehen Anfragen verloren.

6. **Legacy Code:** Shell Commands in configuration.yaml, Reste von v1/v2 (`/config/jarvis/bot/`).

### Grenzen

7. **Single-User:** Nur für einen Telegram-User (254718687) und einen HA-User.
8. **Kein Streaming:** Antworten kommen erst komplett, kein progressives Anzeigen.
9. **Kein Multi-Turn im Web:** Web-Dashboard hat keinen Konversations-Kontext über die Recall-Einträge hinaus.
10. **Keine proaktiven Benachrichtigungen:** Jarvis reagiert nur auf Anfragen oder Cron-Jobs, nicht auf Ereignisse (z.B. "Waschmaschine fertig").

### Offene Ideen (aus ROADMAP.md)

- Voice Pipeline (Whisper + Piper)
- Proaktive Alerts basierend auf HA-Events
- Musik-Geschmack lernen (music_preferences-Tabelle existiert, leer)
- Mental Journaling
- Android Companion Widget
- Kontext-Engine (Tageszeit, Wetter, Stimmung)

---

## 10. Was bei Migration erhalten bleiben muss

### Kritisch (Datenverlust = Nutzerverlust)

1. **jarvis.db** — Komplette Chat-History (580 Konversationen), Core Memory, Token-Logs, Cron-Logs, Action-Logs, Media-Referenzen
2. **media/** — 438 gespeicherte Dateien (Fotos, PDFs, Newsletter)
3. **Core Memory Blöcke** — persona, user, context
4. **Cron-Config** — Morgenbrief, Abendbrief, Wochenbericht Zeitpläne

### Wichtig (Funktionsverlust ohne)

5. **Skill-Definitionen** (*.md) — 15 Skills mit Prompts, Keywords, Tier-Zuweisungen
6. **Tool Masking** (skills-tools.json) — Welcher Skill welche Tools sehen darf
7. **Tier-System** (tier-check.js) — T0–T4 Zugriffskontrolle
8. **Web+Write Isolation** — Defense-in-Depth gegen Prompt-Injection
9. **Guardrails** — Output-Sanitization
10. **PDF-Pipeline** — Newsletter → PDF → Telegram Workflow

### Nice-to-Have

11. **Telegram User-ID** (254718687) — für nahtlosen Übergang
12. **Token-Tracking-History** — für Kosten-Analyse
13. **Incident-Log** — für Debugging
14. **Cron-Log** (12789 Einträge) — für Reliability-Analyse

### Architektur-Entscheidungen die sich bewährt haben

- **Skills als Markdown** — leicht editierbar, klar strukturiert (YAML Frontmatter + Prompt)
- **MCP für Tool-Zugriff** — standardisiert, erweiterbar
- **Tier-System** — skalierbare Zugriffskontrolle
- **Tool Masking pro Skill** — Principle of Least Privilege
- **Recall mit FTS** — schnelle Suche über Chat-History
- **PDF-Newsletter** — gut lesbar, archivierbar, via Telegram sendbar
