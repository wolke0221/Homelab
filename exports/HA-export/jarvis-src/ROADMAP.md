# Jarvis v3 — Refactoring-Roadmap & Implementierungs-Spec

> Zweck: Priorisierter Leitfaden für die Umsetzung der Code-Review-Findings (Juli 2026).
> Dient gleichzeitig als **Session-Bootstrap** für neue Claude-Sessions (Browser oder Claude Code):
> Repo klonen bzw. öffnen, dieses Dokument lesen, Status-Tabelle prüfen, beim nächsten offenen WP weitermachen.
>
> Workflow: Spec hier → Patch wird in der Claude-Session erzeugt → per `git apply` auf dem HA angewendet →
> Add-on-Neustart → Live-Test → **Commit & Push zeitnah**, damit die nächste Session den aktuellen Stand klont.

---

## Status

| WP | Titel | Prio | Aufwand | Status |
|----|-------|------|---------|--------|
| WP1 | Web-Auth fail-closed | P0 | S | ☑ erledigt (ad2e8ca) |
| WP2 | Tier-System fail-closed | P0 | S | ☑ erledigt (62319e5) |
| WP3 | Web-Skill-API durch skillCreate-Pipeline | P0 | M | ☐ offen |
| WP4 | Tool-Namen-Kanonisierung | P1 | S | ☐ offen |
| WP5 | Telegram-Härtung (Callback-Auth, allowed_users) | P1 | S | ☐ offen |
| WP6 | Bugfix-Bundle | P1 | M | ☐ offen |
| WP7 | Agent-SDK-Migration + Per-Call-Approval | P2 | XL | ☐ offen |
| WP8 | Gemeinsamer Memory-Core (MCP ↔ Hauptprozess) | P3 | M | ☐ offen |
| WP9 | YAML-Parsing auf gray-matter umstellen | P3 | S | ☐ offen |

Legende Aufwand: S = < 1h, M = halber Tag, XL = mehrere Sessions, in Phasen.
Status pflegen: ☐ offen → ◐ in Arbeit (Branch nennen) → ☑ erledigt (Commit-Hash nennen).

---

## P0 — Aktiv ausnutzbare Sicherheitslücken

### WP1 — Web-Auth fail-closed

**Problem:** `src/interfaces/web.js` — Middleware lässt bei `!token || token === 'changeme'` alle Requests durch.
Default in `addon/config.yaml` ist `"changeme"` → API auf Port 8099 im LAN komplett offen.
Zusätzlich wird der Token als Query-Parameter akzeptiert (`?token=`) → leakt in Logs/History.

**Änderungen:**
1. `initWeb()`: Wenn Token fehlt, leer oder `changeme` ist → Web-Server **nicht starten**,
   `log.error` mit klarer Anleitung, Telegram-Hinweis an Owner (falls verfügbar). Rest von Jarvis läuft weiter.
2. Query-Token-Support entfernen. Ausnahme: SSE `/logs/stream` kann keinen Header setzen →
   dort stattdessen kurzlebiges Session-Token einführen (per `POST /api/auth/sse-ticket` mit Bearer-Auth holen,
   60 s gültig, einmalig) — oder SSE vorerst deaktivieren (ist ohnehin ein Stub, siehe WP6).
3. Token-Vergleich mit `crypto.timingSafeEqual` (beide Seiten auf Buffer gleicher Länge bringen, sonst sofort ablehnen).
4. `/api/health` bleibt ohne Auth (wird von HA-Watchdog gebraucht), darf aber nur `{status}` liefern, keine Details.
5. Frontend (`public/app.js`): Token-Handling anpassen (nur noch Header), Fehlermeldung bei 401 mit Setup-Hinweis.

**Akzeptanzkriterien:**
- Add-on mit Default-Config: Dashboard antwortet nicht (Port zu oder 503), Telegram funktioniert normal.
- Mit gesetztem Token: alle bisherigen Dashboard-Funktionen unverändert.
- `curl http://ha:8099/api/status` ohne Header → 401. Mit `?token=RICHTIG` → 401.

---

### WP2 — Tier-System fail-closed

**Problem:** `src/core/tier-check.js` — `getTier()` gibt für unbekannte Tools `1` (auto-allow) zurück.
`Bash`, `Write`, `Edit`, `Glob`, `Grep`, `Task` etc. stehen nicht in der TIER_MAP → Shell-/Dateizugriff auf T1.
`mcp__jarvis-memory__*` defaultet auf T0. `_default: ['*']`-Fallback in tool-masking verschärft das.

**Änderungen:**
1. Explizite Einträge: `Bash: 4`, `Write: 4`, `Edit: 4`, `NotebookEdit: 4`, `Task: 4`, `Read: 0`, `Glob: 0`, `Grep: 0`,
   `WebSearch: 0`, `WebFetch: 0` (Read-only-Klassifizierung von WebFetch bewusst: Exfiltrationsrisiko wird
   durch die bestehende Web+Write-Isolation im Executor adressiert, langfristig durch WP7).
2. Default für unbekannte Tools: **T3** (needsApproval) statt T1. Pattern-Fallbacks für `mcp__homeassistant__*`
   und `mcp__spotify__*` (T1) bleiben, aber `mcp__jarvis-memory__*`-Default von T0 auf T1 anheben —
   T0 nur noch für explizit gelistete Memory-Tools.
3. `filterToolsByTier()` in `executor.js`: Wildcards nicht mehr blind durchreichen —
   Wildcard gegen TIER_MAP expandieren; enthält die Expansion T3/T4-Tools, diese als explizite
   Ausschlüsse loggen und per `--disallowedTools` an die CLI geben (prüfen, ob CLI-Version das Flag kennt;
   sonst Wildcard durch die expandierte, gefilterte Liste ersetzen).
4. `loadToolMap()`-Fallback: `_default` von `['*']` auf konservative Read-only-Liste ändern
   (`core_memory_read`-Familie + WebSearch), plus warnender Log.
5. Tests in `tier-check.test.js` ergänzen: `getTier('Bash') === 4`, `getTier('völlig_unbekannt') === 3`,
   Wildcard-Expansion schließt T3+ aus.

**Akzeptanzkriterien:** Tests grün; ein Skill mit erfundenem Tool-Namen führt zu Approval-Anfrage statt Auto-Allow.

---

### WP3 — Web-Skill-API durch die skillCreate-Pipeline

**Problem:** `PUT /api/skills/:name` (web.js) schreibt beliebigen Content + beliebige Tool-Listen direkt auf Platte.
Die 9 Sicherheitsschichten in `skillCreate()` gelten nur für den Telegram-Self-Build-Pfad.
`updateToolMap()` validiert praktisch nichts → T3-Tools per Web jedem Skill zuweisbar.

**Änderungen:**
1. `skill-tools.js`: `skillCreate()` um Option `{ source: 'web'|'telegram', allowSystemEdit: false }` erweitern,
   sodass der Web-Pfad dieselbe Validierung durchläuft (Injection-Patterns, Blacklist, Tier-Deckel, bekannte Tools).
2. `PUT /skills/:name` zerlegt eingehenden Content in Frontmatter + Prompt (nach WP9: via gray-matter;
   bis dahin über den bestehenden Parser aus intent-router) und ruft `skillCreate()` auf statt `writeFileSync`.
3. **System-Skills:** Bearbeitung über Web erlauben (das ist der legitime Use-Case des Dashboards),
   aber: Tool-Liste eines System-Skills darf nur innerhalb der bereits zugewiesenen Tools ±T0/T1-Tools geändert werden;
   T2+-Erweiterung eines System-Skills erfordert Telegram-Approval → Endpoint liefert 409 mit Hinweis,
   Approval-Request wird an Owner-Chat geschickt (bestehendes `requestApproval()` wiederverwenden).
4. `PUT /api/tools/:skill` genauso härten: gegen TIER_MAP/known patterns validieren, T3+ nur mit Telegram-Approval.
5. `DELETE /skills/:name`: System-Skill-Schutz ergänzen (fehlt aktuell komplett).

**Akzeptanzkriterien:**
- `PUT /skills/x` mit `tools: ["mcp__homeassistant__ha_config_remove_automation"]` → 4xx bzw. Approval-Flow.
- Prompt mit Injection-Pattern → 400 mit Fehlermeldung.
- Normales Editieren eines bestehenden Skills im Dashboard funktioniert unverändert.

---

## P1 — Strukturelle Härtung & Bugs

### WP4 — Tool-Namen-Kanonisierung

**Problem:** Memory-Tools existieren in zwei Schreibweisen (`db_write` vs. `mcp__jarvis-memory__db_write`).
Folgen: (a) Web+Write-Isolation in `executor.js` prüft nur die präfixierte Form — `['WebSearch','db_write']`
rutscht durch; (b) skill-builder.md dokumentiert unpräfixierte Namen, die die Validierung passieren,
aber zur Laufzeit nicht matchen → Skill hat stillschweigend keine Tools.

**Änderungen:**
1. Neue Funktion `canonicalizeTool(name)` in tool-masking.js: Map unpräfixiert → `mcp__jarvis-memory__…`.
2. Anwenden an allen Eingangs-Punkten: `skillCreate()`, `updateToolMap()`, `getTools()`-Rückgabe, Executor-Eingang.
3. `WEB_TOOLS`/`WRITE_TOOLS`-Vergleich im Executor auf kanonisierte Namen umstellen.
4. TIER_MAP: unpräfixierte Duplikate entfernen (nach Kanonisierung überflüssig).
5. skills-tools.json einmalig migrieren (Script oder Hand), skill-builder.md-Doku angleichen.

### WP5 — Telegram-Härtung

1. `handleCallbackQuery()`: `query.from.id` gegen `allowed_users` prüfen — sonst `answerCallbackQuery('Nicht autorisiert')`.
   Betrifft Approvals UND Skill-Create-Bestätigungen.
2. `isAllowedUser()`: leere `allowed_users`-Liste = **deny all** + einmaliger Warn-Log mit der eigenen Chat-ID
   des Absenders (damit Erst-Setup einfach bleibt: ID aus dem Log in die Config übernehmen).
3. Approval-Nachricht: konkrete Tool-Liste des Skills mit anzeigen (nicht nur Skill-Name + Tier).

### WP6 — Bugfix-Bundle

Alle klein, in einem Patch bündelbar; jeweils Datei → Fix:

1. `telegram.js / handleReaction`: reagierte Nachricht statt „neueste Assistant-Nachricht" speichern.
   Dafür beim Senden jeder Antwort `sentMsg.message_id` ↔ `conversations.id` in neuer Tabelle/Spalte
   `tg_message_id` ablegen; Reaction-Handler lookup't darüber. (Migration `002_tg_message_id.sql`.)
2. `error-handler.js / isAuthError`: Substring `'token'` und `'auth'` entfernen; stattdessen auf
   `'401'`, `'Unauthorized'`, `'invalid.*credential'`, `'authentication_error'` matchen. `isMcpCrash`:
   `'spawn'` nur in Kombination mit `ENOENT`/`EACCES` des MCP-Binaries werten.
3. `executor.js / parseStreamJson`: „längster Assistant-Text"-Fallback nur nutzen, wenn `result` **leer** ist —
   nicht wenn er „kurz" ist (< 100 Zeichen ist oft die korrekte finale Antwort). Stattdessen den **letzten**
   Assistant-Text bevorzugen, nicht den längsten.
4. `executor.js / callClaude`: doppelten Timeout entfernen (spawn-Option raus, manueller Timer bleibt);
   nach SIGTERM 5 s Grace, dann SIGKILL.
5. `memory.js / recallGetRecent`: `ORDER BY id DESC` statt `created DESC`.
6. `cron.js / runDbBackup`: `execSync('sqlite3 …')` durch `db.backup(targetPath)` (better-sqlite3, async, WAL-sicher)
   ersetzen; Backup-Rotation (max. 7 Dateien) ergänzen.
7. `web.js`: `/logs/stream`-Stub entweder funktional machen (Logger-Emitter → SSE) oder entfernen.
8. `telegram.js`: doppelte `polling_error`-Registrierung entfernen.
9. `index.js / setupGlobalHandlers`: bei `uncaughtException` Incident loggen und **beenden** (exit 1) —
   HA-Addon mit `boot: auto` startet sauber neu; Weiterlaufen in korruptem Zustand ist riskanter.

---

## P2 — Der große Umbau

### WP7 — Agent-SDK-Migration mit Per-Call-Approval

**Ziel:** CLI-Subprozess + stdout-Parsing ersetzen durch `@anthropic-ai/claude-agent-sdk`.
Gewinn: `canUseTool`-Hook = echtes Human-in-the-Loop **pro Tool-Aufruf mit sichtbarem Input**,
gefülltes `input`-Feld im action_log, Service-Level-Tiering für `ha_call_service`, kein Parsing, kein Prozess-Spawn.

**Vorab in der Session klären (Doku lesen, nicht raten):** aktuelle SDK-API für `canUseTool`/Permission-Hooks,
MCP-Server-Konfiguration im SDK, Auth-Verhalten (Credentials vom Terminal-Addon weiterverwendbar?).

**Phasen (jeweils eigener Patch, System bleibt zwischen Phasen lauffähig):**

- **Phase A — Executor-Kern:** `callClaude()` durch SDK-`query()` ersetzen; gleiche Signatur/Rückgabe
  (`{text, usage, model, requestId}`) beibehalten, damit telegram.js/web.js/cron.js unverändert bleiben.
  `parseStreamJson` entfällt. Feature-Flag `config.claude.engine: 'sdk'|'cli'` für Rollback.
- **Phase B — canUseTool-Hook:** Hook implementiert die Tier-Logik zur **Laufzeit**:
  T0/T1 → allow + action_log **mit Input**; T2 nachts / T3 → `requestApproval()` mit Tool-Name + Input-Preview
  im Telegram-Button-Dialog (Timeout 60 s → deny); T4 → deny.
  Der bisherige Pre-Flight-Check (`filterToolsByTier`) bleibt als erste Schicht bestehen (Defense in Depth).
- **Phase C — Service-Granularität:** Für `ha_call_service` das Input-Objekt inspizieren:
  Domain-Map `{light: 1, switch: 1, media_player: 1, climate: 2, cover: 2, lock: 3, alarm_control_panel: 3, …}`,
  unbekannte Domain → T2. Konfigurierbar über jarvis.config.yaml.
- **Phase D — Aufräumen:** CLI-Pfad entfernen, `--allowedTools`-Logik durch SDK-Äquivalent ersetzen,
  Web+Write-Isolation in den Hook verlagern (dynamisch: sobald WebFetch benutzt wurde, Write-Tools für den
  Rest des Runs sperren — das ist stärker als die statische Vorab-Filterung).

**Akzeptanz Phase B (Kernstück):** Telegram-Approval zeigt „`ha_config_remove_automation` →
`automation.gartenlicht` — erlauben?"; action_log enthält den Input; Deny bricht nur den Tool-Call ab,
Claude kann verbal reagieren.

---

## P3 — Qualität & Wartbarkeit

### WP8 — Gemeinsamer Memory-Core

`src/core/memory-core.js` extrahieren (reine DB-Funktionen, bekommt `db`-Handle als Parameter):
coreMemoryRead/Update, recallSearch (FTS!), dbQuery/dbWrite (eine Kategorien-Liste), media-Funktionen.
`memory.js` und `mcp/server.js` importieren beide daraus. Behebt die bereits vorhandene Divergenz
(LIKE vs. FTS, 9 vs. 4 Kategorien). Tests aus memory.test.js auf den Core umziehen.

### WP9 — YAML via gray-matter

`parseYamlSimple` (intent-router.js) und die Regex-Frontmatter-Edits in web.js (`forceYamlTier`,
`resolveToolsForSkill`) durch `gray-matter` ersetzen (lesen **und** schreiben via `matter.stringify`).
Skill-Schema danach zentral validieren (eine `validateSkillHeader()`-Funktion, von Router, skillCreate
und Web-PUT gemeinsam genutzt).

---

## Session-Bootstrap (für neue Claude-Sessions)

```
1. git clone https://github.com/wolke0221/Portfolio.git   # bzw. Repo liegt lokal vor (Claude Code auf HA)
2. Dieses Dokument lesen (ROADMAP.md im Repo-Root)
3. Status-Tabelle oben prüfen → erstes offenes WP wählen
4. Betroffene Dateien des WP vollständig lesen, BEVOR Code geschrieben wird
5. Patch erzeugen (git format-patch bzw. direkt editieren in Claude Code)
6. Nach Anwendung + Live-Test: Status-Tabelle aktualisieren, committen, pushen
```

Konventionen: Commits `WP<Nr>: <Kurzbeschreibung>` · ein WP = ein Branch/Patch ·
keine WP-übergreifenden Patches (Ausnahme: WP6-Bundle) · bestehende Tests müssen grün bleiben,
jedes P0/P1-WP bringt mindestens einen neuen Testfall mit.
