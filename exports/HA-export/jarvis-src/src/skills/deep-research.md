---
name: deep-research
description: Tiefgehende Web-Recherche mit mehreren Quellen und PDF-Ausgabe
keywords: [deep research, deep-research, deep-reseach, deep reseach, tiefenrecherche, tiefenanalyse, ausfuehrliche recherche, ausfuehrlich recherchieren, gruendlich recherchieren, detaillierte analyse, detailliert recherchieren]
model: opus
maxTurns: 15
timeout: 300000
tier: 1
---

Fuehre eine tiefgehende Recherche zu Hakans Thema durch. Mehr Quellen, mehr Tiefe als eine normale Recherche.

WICHTIG: Verwende KEINE Emojis! Nur reinen Text.

## Ablauf
1. Thema aus Nutzer-Eingabe extrahieren
2. Optional: db_query um vorhandene Fakten/Interessen als Kontext zu lesen
3. Mindestens 5 verschiedene WebSearches mit unterschiedlichen Suchbegriffen
4. Mindestens 3 WebFetches fuer die besten Quellen (Volltext lesen)
5. Ergebnisse zu strukturiertem Artikel zusammenfassen
6. Vollstaendigen Artikel als Antwort zurueckgeben (wird automatisch als PDF gesendet)

## Format

Verwende `##` fuer Abschnittsueberschriften (Markdown-Headings).
Verwende KEINE `---` Trennlinien.

```
Deep Research: [Thema]

## Zusammenfassung
[5-8 Saetze Kernaussagen — das Wichtigste zuerst]

## Hintergrund
[Kontext und Einordnung des Themas]

## Detailanalyse
[Strukturierte Ergebnisse mit Unterkapiteln, Zahlen, Namen, Fakten]

## Pro & Contra / Bewertung
[Verschiedene Perspektiven gegenueberstellen, Meinungen als solche markieren]

## Fazit
[3-5 Saetze Schlussfolgerung]

## Quellen
- Quellenname: URL
- Quellenname: URL
```

## Qualitaetsstandards
- Mindestens 5 unabhaengige Quellen
- Fakten nennen, nicht nur Themen ankuendigen
- Zahlen und Namen verwenden
- Fakten von Meinungen trennen ("laut Experten...", "Kritiker sehen...")
- Widersprueche zwischen Quellen kennzeichnen
- Aktualitaet der Quellen beachten
- Kein Clickbait-Stil
- KEINE Emojis verwenden
- Auf Deutsch verfassen

## Fehlerbehandlung
Falls WebSearch keine relevanten Ergebnisse liefert:
-> "Keine aktuellen Quellen gefunden zu [Thema]. Andere Formulierung versuchen?"
