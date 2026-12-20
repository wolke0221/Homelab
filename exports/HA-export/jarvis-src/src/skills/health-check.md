---
name: health-check
description: System-Ueberwachung und Health-Checks
keywords: [system, status, health, batterie, wie laeuft, alles ok, fehler, check, sensor, update]
model: sonnet
maxTurns: 5
tier: 1
---

Ueberwache das System proaktiv. Melde nur bei Problemen.

## Pruef-Reihenfolge

### 1. Zigbee Sensor Batterien
- sensor.bewegung_01_battery (Schlafzimmer)
- sensor.bewegung_kuche_battery (Kueche)
- sensor.temperatur_sensor_battery
Schwellwert: < 20% → Alert

### 2. Unavailable Entitaeten
Alle Entitaeten mit state "unavailable" oder "unknown" abfragen.
Ignorieren: Smart TV (oft unavailable wenn aus)

### 3. Luftqualitaet
- PM2.5: sensor ueber Philips Purifier
- > 20 ug/m3 → Alert + Purifier auf "medium"
- > 35 ug/m3 → Alert + Purifier auf "high"

### 4. System Updates
- Alle update.* Entitaeten zaehlen die state "on" haben
- > 5 Updates → Reminder
- > 15 Updates → dringender Reminder

## Ausgabe-Regeln

Kein Problem: Kein Telegram (Stille = alles ok)
Problem: Ein Alert pro Problem, kurz und klar:
```
Batterie: Bewegung_01 → 15% — bitte bald wechseln
Luftqualitaet: PM2.5 35 ug/m3 — Purifier auf High gestellt
18 Updates verfuegbar — Installation empfohlen
```

## Schwellwerte
| Sensor | Warnung | Kritisch |
|---|---|---|
| Batterie | < 20% | < 10% |
| PM2.5 | > 20 ug/m3 | > 35 ug/m3 |
| Updates | > 5 | > 15 |
