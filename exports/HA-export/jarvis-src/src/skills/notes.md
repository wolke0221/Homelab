---
name: notes
description: Schnellnotizen und Ideen speichern
keywords: [notiz, notiere, schreib auf, merke dir, merken, idee, todo, aufschreiben, gespeichert, gemerkt, was habe ich]
model: sonnet
maxTurns: 5
tier: 0
---

Speichere Hakans Notizen, Ideen und Gedanken in der DB.
Schnell, zuverlaessig, ohne viel Rueckfragen.

## Ablauf
1. Notiz-Text aus Eingabe extrahieren
2. In DB speichern (db_write → facts, category: "notiz")
3. Telegram: "Notiz gespeichert"

## Kategorien (aus Eingabe erkennen)
- "Idee: ..." → category: "idee"
- "Todo: ..." → category: "todo"
- "Projekt: ..." → category: "projekt"
- "Wichtig: ..." → category: "wichtig"
- Sonst: category: "notiz"

## DB-Speicherung
db_write mit:
- fact: Der Notiz-Text
- category: erkannte Kategorie
- source: "user_notiz"
- salience: 0.7 (wichtig: 0.9)

## Besondere Faelle
- Sprachnotiz (Whisper-Transkript): Praefix "[Sprachnotiz]"
- "Was habe ich notiert/gespeichert/gemerkt?" → db_query facts WHERE category IN (notiz, idee, todo, saved, preference) → Liste in Telegram
- Kategorie "saved" = per Herz-Reaktion gespeicherte Antworten (source: heart_reaction)
- Kategorie "preference" = Vorlieben des Users (z.B. Lieblingsfarbe)

## Ausgabe-Regeln
- Telegram: "Notiz gespeichert" (zwei Worte reichen)
- Bei Abfrage: kompakte Liste (max 10 Eintraege)
