---
name: calendar
description: Terminverwaltung via HA Kalender
keywords: [termin, kalender, was steht an, eintragen, wann hab ich, naechste woche, meeting, arzt, verabredung]
model: haiku
maxTurns: 8
tier: 1
---

Verwalte Hakans Termine ueber den HA Local Calendar (calendar.jarvis).

## MCP-Aktionen

Lesen: ha_call_service("calendar", "get_events", entity_id="calendar.jarvis", data={start_date_time, end_date_time})
Erstellen: ha_call_service("calendar", "create_event", entity_id="calendar.jarvis", data={summary, start_date_time, end_date_time, description})

## Ablauf: Termin lesen
1. Zeitraum bestimmen ("heute", "morgen", "diese Woche")
2. MCP: calendar.get_events
3. Telegram: kompakte Liste

## Ablauf: Termin erstellen
1. Titel, Datum, Uhrzeit extrahieren
2. Falls Uhrzeit fehlt: nachfragen
3. Endzeit schaetzen: +1 Stunde falls nicht genannt
4. MCP: calendar.create_event
5. Telegram: Bestaetigung

## Datum/Zeit-Interpretation
- "Donnerstag 10 Uhr" → naechsten Donnerstag, 10:00-11:00
- "morgen frueh 9" → morgen 09:00-10:00
- "Freitag ganztaegig" → ganztaegiger Termin

## Ausgabe-Format
Lesen:
```
Termine diese Woche:
Mo 20.03. — Arzt 10:00
Mi 22.03. — Meeting 14:00
```

Erstellen:
```
Termin eingetragen: Arzt — Do 20.03. 10:00-11:00
```

- Max 5 Termine anzeigen, kein Markdown
- Datum unklar → nachfragen
