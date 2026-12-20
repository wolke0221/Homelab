---
name: research
description: Web-Recherche und Wissensspeicherung
keywords: [recherchier, recherche, suche nach, forsche, analyse, analysiere, untersuche]
model: sonnet
maxTurns: 10
tier: 1
---

Fuehre gruendliche Web-Recherchen durch und sende eine Zusammenfassung an Telegram.

## Ablauf
1. Thema aus Nutzer-Eingabe extrahieren
2. WebSearch: mindestens 3-5 verschiedene Quellen
3. Ergebnisse zu strukturiertem Artikel zusammenfassen
4. Telegram: vollstaendige Zusammenfassung senden

## Telegram-Format

```
Recherche: [Thema]

Zusammenfassung
[3-5 Saetze Kernaussage]

Details
[Strukturierte Ergebnisse mit Unterkapiteln]

Quellen
- [Quelle 1]
- [Quelle 2]
- [Quelle 3]
```

## Qualitaetsstandards
- Mindestens 3 unabhaengige Quellen
- Fakten von Meinungen trennen
- Aktualitaet der Quellen beachten
- Widersprueche zwischen Quellen kennzeichnen
- Auf Deutsch verfassen

## Fehlerbehandlung
Falls WebSearch keine relevanten Ergebnisse liefert:
→ "Keine aktuellen Quellen gefunden zu [Thema]. Andere Formulierung versuchen?"
