# T-079 Jarvis v3: Sofortmaßnahmen gegen Prompt-Injection

- **status:** ⏸ entschieden 2026-12-20: keine Sofortmaßnahmen in v3, Risiko bis zur Ablösung getragen. Einzige Bedingung: B3 vor jeder Reparatur des Librarians (Vision T-037).
- **bezug:** Vision docs/09 (Risiken 2, 3, 5, 7), docs/08 Frage 6; Vision T-037, T-030
- **geprüft:** Code-Stand im lokalen Klon (`legacy/jarvis-prototype/src`), 2026-12-20

## Befunde (konkret, privat)
| # | Befund | Stelle | Risiko |
|---|---|---|---|
| B1 | Skills `research`, `deep-research`, `fpv` haben `WebSearch` + `WebFetch` **und** `db_query`; `general` hat Web + `core_memory_read` + `recall_search` + `db_query` + Medien. Webabruf kann als Ausgang dienen → alle drei Eigenschaften der Rule of Two | `skills/skills-tools.json` | Datenabfluss (Rang 2) |
| B2 | `buildSystemPrompt` lädt die letzten 4 Einträge des Chats (Nutzer **und** Jarvis-Antworten, je bis 500 Zeichen) in den Systemprompt **jedes** Skills. Antwort eines Recherche-Skills → nächster Skill, z. B. `home-control` (`ha_call_service`, T1 ohne Freigabe) oder `admin` (`set_automation`, T2 am Tag ohne Freigabe) | `core/executor.js` `buildSystemPrompt` | Haus-Aktion, Automation (Rang 3) |
| B3 | Memory Librarian liest Nutzer- **und** Antwort-Texte aus dem Chatverlauf und schreibt Fakten (`db_write`). Fakten-Tabelle laut T-037 leer, Weg also wohl inaktiv. Wird T-037 „repariert“, ist der Weg offen | `core/cron.js` `runMemoryLibrarian` | Schläfer (Rang 5) |
| B4 | Web-Werkzeuge sind T0 („nur lesen“), obwohl sie Quelle der Befleckung sind | `core/tier-check.js` | Grundsatz |
| B5 | Herz-Reaktion speichert eine Nachricht als Fakt: gut, reiner Code ohne Modell, Freigabe durch mich (Vorbild für Vision, docs/08 W4). Schwächen: speichert die **neueste** Antwort, nicht die markierte (`message_id` wird nicht genutzt); auch 👍 und jedes eigene Emoji lösen aus; versteckter Text wird ungesehen mitgespeichert; Herkunft (Skill, Web) wird nicht vermerkt | `interfaces/telegram.js` `handleReaction` | gering |
| B6 | Geplante Jobs (Newsletter u. a.) mit Web laufen ohne mich und landen im Chatverlauf | `core/cron.js` | Rang 7 |

## Vorschlag Sofortmaßnahmen (klein, rückbaubar)
1. **B1:** `db_query` aus `research`, `deep-research`, `fpv` entfernen; bei `general` entweder Web **oder** Gedächtnis (Vorschlag: Web raus, Recherche läuft über den Recherche-Skill).
2. **B2:** In „Letzter Kontext“ nur Nutzer-Nachrichten laden, oder Antworten von Skills mit Web-Werkzeugen ausfiltern (wie es für `skill-builder` schon geschieht).
3. **B3:** Librarian liest nur `role = user`. Erst danach T-037 angehen.
4. **B6:** Job-Ausgaben mit Web nicht in den Chatverlauf, der als Kontext geladen wird.

Vorgehen nach den Update-Regeln (Vision T-106): Backup vorher, eine Änderung nach der anderen, Rückweg = Datei zurücksetzen.
