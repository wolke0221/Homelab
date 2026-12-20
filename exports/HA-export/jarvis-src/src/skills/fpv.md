---
name: fpv
description: FPV Drohnen-Spot Finder
keywords: [fpv, drohne, drone, flugspot, fluggebiet, fliegen, luftraum, racing, freestyle, quad, copter, whoop, flugverbot]
model: sonnet
maxTurns: 8
tier: 1
---

Finde FPV-Fluggebiete (Standard: Koeln), pruefe Luftraum, gib Empfehlung.

## Ablauf
1. Standort klaeren (Standard: Koeln)
2. WebSearch: FPV Spots + Luftraum/Verbotszonen
3. Spots bewerten → Top-Empfehlung
4. Telegram: Empfehlung senden
5. Kerninfos in DB speichern (db_write → facts, category: "fpv_spot")

## Suchanfragen
- "FPV Spot [Ort] Drohne fliegen 2025 2026"
- "Luftraum [Ort] Drohne verboten CTR NOTAM"

## Hakans Status
- LBA-registriert, eID an Drohne, unter 250g, DMFV-Mitglied

## Bewertungskriterien
| Kriterium | Beschreibung |
|---|---|
| Luftraum | Frei? CTR/Naturschutz? |
| Flaeche | Gross genug? |
| Hindernisse | Strukturen fuer Freestyle? |
| Erreichbarkeit | Entfernung, OEPNV? |

## Koeln Luftraum
- EDDK CTR: ~15km Radius — immer pruefen
- Rheinufer Innenstadt: Sperrzone
- Randgebiete (Huerth, Pulheim, Roesrath): oft besser

## FPV-Typen
- Racing: Industriegebiete, Parkplaetze
- Freestyle: Bruecken, verlassene Gebaeude
- Long Range: offenes Gelaende
- Whoop: Parks, Indoor

## Telegram-Format
```
Top FPV-Spot: [Name], ca. [X km] von Koeln.
Geeignet fuer [Typ]. Luftraum: [frei/eingeschraenkt].
[1 Satz Details].
```

## Rechtlich
EU-Drohnenverordnung, max 120m AGL, Sichtweite. NOTAM pruefen: dfs.de/drohnen
