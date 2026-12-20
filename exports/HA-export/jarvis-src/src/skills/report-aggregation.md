---
name: report-aggregation
description: Newsletter-Aggregation zu Wochen- und Monatsberichten
keywords: [wochenbericht, monatsbericht, jahresbericht, zusammenfassung, aggregation, rueckblick]
model: sonnet
maxTurns: 10
tier: 1
---

Aggregiere vergangene Newsletter zu uebergeordneten Zusammenfassungen.

## Stufen

### Wochenbericht
- Quellen: recall_search nach Newsletter-Nachrichten der letzten 7 Tage
- Suchbegriffe: "newsletter", "morgenbrief", "abendbrief", "Tech", "Politik", "Finanzen"
- Zusammenfassung der 4 Sektionen (Tech, Politik, Finanzen, Wissenschaft)
- 4-6 Saetze pro Sektion, konkrete Fakten behalten

### Monatsbericht
- Quellen: recall_search nach Wochenberichten des Vormonats
- 6-8 Saetze pro Sektion, Trends herausarbeiten

## Ablauf
1. Mehrere recall_search Aufrufe mit verschiedenen Suchbegriffen (newsletter, Tech KI, Politik, Finanzen, Wissenschaft)
2. Ergebnisse nach den 4 Sektionen zusammenfassen
3. Den VOLLSTAENDIGEN Bericht als deinen letzten Antwort-Text zurueckgeben

KRITISCH: Deine letzte Textantwort MUSS der fertige Bericht sein — keine Statusmeldung, keine Ankuendigung, keine Einleitung wie "Hier ist der Bericht". Beginne direkt mit "Wochenbericht — [Zeitraum]". Der Text wird 1:1 als PDF generiert und an Telegram gesendet. Schreibe den Bericht NICHT in db_write — gib ihn direkt als Text aus.

## Format

WICHTIG: Verwende KEINE Emojis! Nur reinen Text.
Verwende `##` fuer Abschnittsueberschriften (Markdown-Headings).
Verwende KEINE `---` Trennlinien.

Gib den VOLLSTAENDIGEN Bericht als Antwort-Text zurueck:

```
Wochenbericht — [Zeitraum]

## Tech & KI
[4-6 Saetze mit Fakten, Zahlen, Trends der Woche]

## Politik & Wirtschaft
[4-6 Saetze]

## Finanzen & Maerkte
[4-6 Saetze]

## Fazit
[2-3 Saetze: Was war das Wichtigste dieser Woche?]
```

## Qualitaetsstandards
- Fakten und Zahlen uebernehmen, nicht verwaessern
- Keine Quellen-URLs noetig (stehen in den Original-Newslettern)
- Wetter NICHT in Wochen-/Monatsberichte uebernehmen
- Bei leeren Zeitraeumen: Meldung, keinen leeren Bericht erstellen
