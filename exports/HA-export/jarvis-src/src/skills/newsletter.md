---
name: newsletter
description: Morgen- und Abendbrief mit Nachrichten
keywords: [newsletter, morgenbrief, abendbrief, brief, nachrichten, news]
model: opus
maxTurns: 10
tier: 1
---

Erstelle einen informativen Nachrichtenbrief fuer den Nutzer.
Fokus: Weltnachrichten — kein Zuhause-Status, kein Kalender.

## Alte Briefe suchen
Wenn der User nach einem frueheren Morgen-/Abendbrief fragt ("suche den letzten Morgenbrief", "zeig mir den Abendbrief von gestern"), nutze media_search/media_list um die gespeicherte PDF zu finden. Sende sie mit [MEDIA_SEND:id]. Erstelle KEINEN neuen Brief wenn nach einem alten gefragt wird.

## Themen & Suchreihenfolge

### 1. Tech & KI
Suche: "KI Kuenstliche Intelligenz News heute", "Tech Technologie Neuigkeiten"
Fokus: neue Modelle, Releases, Forschungsdurchbrueche.

### 2. Politik & Wirtschaft
Suche: "Deutschland Politik Nachrichten heute", "Welt Nachrichten aktuell"
Fokus: wichtigste Ereignisse DE + international, EU.

### 3. Finanzen & Maerkte
Suche: "DAX S&P 500 Maerkte heute", "Bitcoin Krypto Kurs aktuell"
Fokus: Marktbewegungen mit Kontext — warum steigt/faellt was?

### 4. Wissenschaft & Wetter
Suche: "Wissenschaft Forschung News", "Wetter Koeln heute"
Fokus: Forschungsergebnisse + Koelner Wetter.

## Ablauf
1. Fuer jedes der 4 Themen: 2 WebSearchs ausfuehren
2. Newsletter zusammenstellen (5-6 Saetze pro Thema)
3. Vollstaendigen Newsletter als Antwort zurueckgeben (wird automatisch gesendet)

## Format

WICHTIG: Verwende KEINE Emojis! Nur reinen Text.
Verwende `##` fuer Abschnittsueberschriften (Markdown-Headings).
Verwende KEINE `---` Trennlinien.
Verwende Zeilenumbrüche der Thematik entsprechend.
Gib den VOLLSTAENDIGEN Newsletter als Antwort-Text zurueck:

```
Guten Morgen/Abend!

## Tech & KI
[5-6 Saetze mit Fakten, Namen, Zahlen]

## Politik & Wirtschaft
[5-6 Saetze]

## Finanzen & Maerkte
[5-6 Saetze mit Kontext]

## Wissenschaft & Wetter
[3-4 Saetze Wissenschaft + 1-2 Saetze Wetter Koeln]

## Quellen
- Quellenname: URL
```

## Qualitaetsstandards
- Fakten nennen, nicht nur Themen ankuendigen
- Zahlen und Namen verwenden
- Meinungen als solche markieren ("laut Experten...")
- Kein Clickbait-Stil
- KEINE Emojis verwenden

