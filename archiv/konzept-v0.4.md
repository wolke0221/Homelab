> **Archiv:** Fassung v0.4 vom 2026-12-20, ersetzt durch die gekürzte KONZEPT.md (v0.5). Nur noch als Nachschlagewerk.

# Konzept: J.A.R.V.I.S. im Homelab

> **Status:** Entwurf v0.4 (2026-12-20), noch nicht abgestimmt.
> **Rolle:** Dieses Dokument ist die Grundlage des Projekts. Die [Roadmap](docs/03-roadmap.md) und die
> [Tasks](TASKS.md) werden **daraus abgeleitet**. Ändert sich das Konzept, werden Roadmap und Tasks angepasst, nicht umgekehrt.
>
> Jeder Abschnitt hat einen Status: 🟢 abgestimmt · 🟡 Entwurf (Vorschlag von Claude, bitte prüfen) · ⚪ offen (Input von Hakan nötig)

---

## 1. Leitbild 🟡

Ein KI-Assistent nach dem Vorbild von J.A.R.V.I.S. aus Iron Man, der **alle Geräte und Hobbys zentral verknüpft**:
Smarthome, Homelab, 3D-Druck, FPV und Modding. Er hört und spricht, sieht (Kamera), überwacht, erinnert sich und
hat eine Oberfläche, die dem Film möglichst nahekommt.

**Das Kernproblem heute:** Es gibt Claude an drei Stellen (PC, HA, Pi), aber getrennt. Wissen, Zugriff und Kontext
sind über die Geräte verstreut.

### Leitprinzipien
| # | Prinzip | Bedeutung |
|---|---|---|
| P1 | Zentral, aber nicht zerbrechlich | Ein Jarvis für alles, aber das Smarthome funktioniert auch ohne ihn. Der PC ist keine Pflicht-Komponente. |
| P2 | Erst nützlich, dann schön | Jede Ausbaustufe bringt etwas, das im Alltag genutzt wird. |
| P3 | Sicherheit vor Bequemlichkeit | Je mächtiger Jarvis wird (Shell, Docker, Drucker), desto strenger die Freigaben. Das bestehende Tier-System ist gesetzt. |
| P4 | Erweitern statt neu bauen | Jarvis v3 funktioniert und wird ausgebaut. |
| P5 | Lokal, wo sinnvoll | Sprache und Kamera bevorzugt lokal verarbeiten, Claude für das Denken. |

---

## 2. Nutzungsszenarien ⚪

> Die Szenarien bestimmen die Prioritäten. Bitte ergänzen, streichen und gewichten.

| ID | Szenario | Beteiligte Teile | Prio |
|---|---|---|---|
| S1 | **Am PC arbeiten:** Ich arbeite in VS Code und kann aus einer Claude-Session heraus HA, Pi und Jarvis bedienen und dokumentieren. | Zentraler Zugang, Wissen | ? |
| S2 | **Raum betreten:** „Jarvis, Status.“ Er antwortet per Sprache: Wetter, Termine, Druckfortschritt, Auffälligkeiten. | Voice, Core, Monitoring | ? |
| S3 | **3D-Druck läuft:** Jarvis zeigt die Kamera im HUD, erkennt einen Fehldruck und meldet sich per Sprache bzw. Handy. | Drucker, Kamera, Vision, HUD | ? |
| S4 | **Unterwegs:** Am Handy das HUD öffnen, Zustand des Zuhauses sehen, Jarvis Aufgaben geben, Aktionen bestätigen. | HUD-PWA, externer Zugriff | ? |
| S5 | **Server-Problem:** Der Pi-Container stürzt ab, Jarvis bemerkt es, meldet es und bietet einen Neustart an (mit Bestätigung). | Monitoring, Pi-Integration | ? |
| S6 | **FPV-Session:** Videos vom PC ins Archiv, am TV ansehen; Jarvis kennt die Spots und das Wetter. | NAS, Medien, FPV-Skill | ? |
| S7 | **Projektgedächtnis:** „Jarvis, was war beim letzten Druck mit PETG das Problem?“ Er findet es in der Wissensbasis. | Wissen (Obsidian) | ? |
| S8 | **Modding/Gaming:** ? (welche Rolle soll Jarvis hier spielen?) | PC-Integration | ? |

---

## 3. Anforderungen 🟡

### 3.1 Fähigkeiten (funktional)
> **Entschieden (2026-12-20):** Sprache, Kamera und 3D-Druck kommen später. Der Fokus liegt zuerst auf der **Architektur**.

Priorität: **M** = Muss · **S** = Soll · **K** = Kann. Bitte prüfen.

| ID | Fähigkeit | Prio | Heute (v3) |
|---|---|---|---|
| F1 | Smarthome abfragen und steuern | M | ✅ |
| F2 | Ein zentraler Zugang zu Claude für alle Geräte (PC, HA, Pi) | M | ❌ |
| F3 | Gedächtnis: Gespräche, Fakten, menschenlesbare Wissensbasis | M | 🟡 nur SQLite |
| F4 | Monitoring aller Geräte mit proaktiven Meldungen | S | 🟡 nur HA-Health |
| F5 | HUD im Film-Look für PC und Handy | S | 🟡 Admin-Dashboard |
| F6 | Sprache: Wake-Word, Spracherkennung, Jarvis-Stimme | später 🟢 | ❌ |
| F7 | 3D-Drucker: Status, Steuerung, Kamera, Fehlererkennung | später 🟢 | ❌ |
| F8 | Proaktiv auf Ereignisse reagieren (nicht nur Cron) | S | ❌ |
| F9 | Pi und Docker-Dienste abfragen und steuern | S | ❌ |
| F10 | PC abfragen/steuern (wenn an) | K | ❌ |
| F11 | Medienserver, FPV-Archiv, Wiedergabe am TV | K | ❌ |
| F12 | Lokale KI-Modelle (eigene Hardware) | K | ❌ |
| F13 | Bestehende Funktionen erhalten: Telegram, Briefings, Spotify, Kalender, Recherche, Media | M | ✅ |

### 3.2 Qualitätsanforderungen (nicht funktional)
| ID | Anforderung | Vorschlag |
|---|---|---|
| Q1 | Verfügbarkeit | Core läuft 24/7 auf einem immer laufenden Gerät. Smarthome-Automationen sind unabhängig von Jarvis. |
| Q2 | Sicherheit | Tier-System für **jede** neue Integration; Aktionen mit Risiko nur mit Bestätigung; Zugriff von außen nur authentifiziert. |
| Q3 | Datenschutz | Gedächtnis, Kamera und Audio bleiben im Heimnetz; an Claude geht nur, was für eine Anfrage nötig ist. |
| Q4 | Reaktionszeit | Sprachbefehl fürs Smarthome < 3 s; Chat-Antwort startet < 2 s (Streaming). Heute: 5–15 s. |
| Q5 | Kosten | Bleibt im Rahmen des Claude-Abos bzw. eines festen Budgets ⚪ |
| Q6 | Wartbarkeit | Neue Fähigkeit = Skill (Markdown) + ggf. MCP-Tool, ohne Umbau des Kerns. |
| Q7 | Datensicherheit | Backups außer Haus (heute nur lokal auf derselben SSD). |

---

## 4. Ausgangslage 🟢

Quellen: `exports/HA-export/SYSTEM-OVERVIEW.md`, `exports/HA-export/JARVIS-OVERVIEW.md`, `legacy/jarvis-prototype/OVERVIEW.md`, `exports/pi5-export/PI5-Bestandsaufnahme.md`, [Inventar](docs/01-inventar.md).

- **HA (Mini-Dell, i5-6500T, 8 GB, 234 GB SSD):** 64 Geräte, 30 Automationen, Zigbee + Thread + Matter, viel Reserve.
  Von außen über `ha.hakan-bulut.de` (Tunnel auf dem Pi) erreichbar, keine Kameras, keine Assist-Pipeline, Piper installiert, Backups nur lokal.
- **Jarvis v3 (HA-Add-on):** reifer Agent-Kern mit Telegram, Web-Dashboard, 15 Skills, Tier-System, 3-Schichten-Gedächtnis,
  Crons. Schwächen: Login über Abo-OAuth bricht regelmäßig, ein CLI-Prozess pro Anfrage (langsam), kein Streaming,
  keine Voice, reagiert nicht auf Ereignisse, Facts-Gedächtnis leer.
- **Pi 5 (8 GB):** Cloudflare Tunnel (`hakan-bulut.de`), Vaultwarden, Portainer, ein zweiter Telegram-Bot (Infobot).
  Genug Leistung, aber **SD-Karte statt SSD, nur WLAN, keine Backups, keine Firewall**, Desktop läuft mit.
- **PC:** Arbeitsplatz, GPU unbekannt. **H2D:** noch nicht eingebunden. **NAS:** nicht vorhanden.
- **Ausgabegeräte für Sprache:** WiiM Amp (Wohnzimmer), WiiM Sound Lite, Android TV, Pixel 8 Pro.

**Querschnittsbefunde aus der Bestandsaufnahme:**
- **Kein Gerät hat ein Backup außer Haus.** HA und Pi sichern (wenn überhaupt) auf denselben Datenträger.
- **Veröffentlichte Dienste ohne zusätzliche Zugangskontrolle:** HA und Vaultwarden (inkl. Admin-Panel) über den Tunnel, ohne Cloudflare Access.
- **Der Mini-Dell (SSD, LAN) ist heute das robusteste Gerät für Dauerbetrieb**, der Pi (SD, WLAN) das schwächste.

---

## 5. Grundsatzfragen 🟡

> Bevor wir ins Detail gehen: Was ist machbar, womit fangen wir an, was muss gekauft werden, wo läuft Jarvis?
> Alles hier ist **Einschätzung und Empfehlung von Claude** und muss besprochen werden.

> Recherche zu vergleichbaren Projekten (OpenClaw, Hermes Agent, Homelab-Jarvis, Remote-Coding): [docs/05-recherche-architekturmuster.md](docs/05-recherche-architekturmuster.md)

### G1 · Was ist realistisch?

| Teil der Vision | Machbarkeit | Horizont | Anmerkung |
|---|---|---|---|
| Ein zentraler Claude-Zugang für alle Geräte | hoch | **jetzt** | Reine Konfiguration (MCP, SSH) |
| Smarthome per Chat | erledigt | – | v3 kann das |
| Wissensbasis (Obsidian) | hoch | **jetzt** | Ordner, Sync, ein paar Tools |
| Monitoring mit Meldungen | hoch | **jetzt** | Fertige Tools vorhanden |
| 3D-Drucker in HA, Kamera live | hoch | **jetzt** | Integration `ha-bambulab`; H2D-Unterstützung vorher prüfen |
| Fehldruck-Erkennung per Claude-Vision | mittel | mittelfristig | Erkennungsqualität und Verbrauch erst testen |
| HUD im Film-Look | hoch, aber viel Arbeit | mittelfristig | Web-Technik kann das; der Aufwand steckt im Design |
| Sprache am Schreibtisch / Handy (Push-to-Talk) | hoch | jetzt bis mittelfristig | Keine neue Hardware nötig |
| Sprache in jedem Raum mit Wake-Word | mittel | mittelfristig | Hardware pro Raum; Deutsch funktioniert, Reaktionszeit ist die Hürde |
| Gespräche so flüssig wie im Film | niedrig bis mittel | Zukunft | Heute 5–15 s pro Antwort. Unter 3 s nur mit Agent SDK, Streaming, schnellen Modellen und lokalen Abkürzungen für einfache Befehle („Licht an“ direkt über HA) |
| Eigene Jarvis-Stimme | mittel | mittelfristig | Eine Stimme im Stil von Jarvis ja; die Originalstimme eines Schauspielers zu klonen nein (Rechte) |
| Jarvis handelt selbst auf PC und Servern | mittel | mittelfristig | Technisch leicht, der Aufwand ist die Absicherung (Tier-System) |
| Lokale KI statt Claude | niedrig | Zukunft | Lokale Modelle kommen für Agenten-Aufgaben nicht an Claude heran. Lokal sinnvoll für Sprache, Bild-Vorfilter, Datenschutz |
| Hologramme, Gestensteuerung | sehr niedrig | Vision | Realistischer Ersatz: Wanddisplay oder Tablet mit HUD |

**Fazit:** Rund 80 % der Vision sind mit heutiger Technik umsetzbar. Die größte Lücke zum Film ist die **Reaktionszeit im Gespräch**, nicht die Optik.

### G2 · Womit können wir jetzt anfangen, ohne etwas zu kaufen?
- Zentraler Claude-Zugang vom PC zu HA und Pi
- Backups außer Haus über Cloud-Speicher (HA kann Backups direkt in die Cloud schreiben)
- Jarvis v3 härten (offene Arbeitspakete), Verbrauch messen
- Obsidian-Wissensbasis
- Monitoring
- Bambu H2D in HA einbinden
- HUD-Prototyp (läuft im Browser auf PC, Handy und dem vorhandenen iPad)
- Sprache v0: Telegram-Sprachnachrichten und Push-to-Talk im HUD

**Alles bis einschließlich eines ersten HUD funktioniert mit den vorhandenen Geräten.**

### G3 · Welche Hardware braucht es, und wann?
Preise sind grobe Schätzungen.

| Anschaffung | Wofür | Priorität | ca. Kosten | Bis dahin |
|---|---|---|---|---|
| Backup-Ziel außer Haus | Q7, alle Geräte | **hoch** | 0 € (Cloud) | – |
| SSD + M.2-Aufsatz + LAN-Kabel für den Pi | Pi zuverlässig machen | mittel | 40–60 € | SD-Karte schonen |
| **Homeserver** (Mini-PC oder NAS mit Docker, siehe G4) | Jarvis-Host, Monitoring, Medien, Backups | mittel | 300–800 € (je nach Platten) | Jarvis bleibt in HA |
| Sprach-Satellit (z. B. Home Assistant Voice) | Sprache im Raum | mittel | ca. 60 € pro Raum | Handy, PC-Mikrofon |
| Wanddisplay für das HUD | Film-Gefühl | niedrig | 0 € (iPad) bis 200 € | Browser |
| Zusätzliche Druckerkamera | zweiter Blickwinkel | niedrig | 30–80 € | eingebaute H2D-Kamera |
| KI-Server mit GPU | lokale Modelle | niedrig | 1.000 € + | Gaming-PC, wenn er läuft |

### G4 · Soll Jarvis aus HA ausgelagert werden?

| Standort | Dafür | Dagegen |
|---|---|---|
| **HA-Add-on (heute)** | Läuft; robustestes Gerät (SSD, LAN); Watchdog und Backup durch HA | Ein Fehler in Jarvis kann das Smarthome treffen; HA-Updates starten Jarvis neu; die HA-Box würde Schlüssel zu allen anderen Geräten halten |
| **Pi 5** | Immer an, Docker, getrennt von HA | **Dort liegt der Passwort-Tresor.** Jarvis mit Docker-Rechten hätte Zugriff auf die Tresor-Daten. Dazu SD-Karte und WLAN |
| **Eigener Homeserver** | Saubere Trennung; Platz für Monitoring, Sprache (Whisper), Medien, Backups; austauschbar | Anschaffung, ein Gerät mehr |
| **Gaming-PC** | Viel Leistung | Läuft nicht immer, scheidet als Host aus |

**Empfehlung:**
1. **Jetzt:** Jarvis bleibt in HA. Es gibt keinen akuten Grund für einen Umzug.
2. **Umzugsauslöser:** Sobald Jarvis Rechte auf anderen Geräten bekommen soll (SSH, Docker-Steuerung), gehört er auf ein eigenes Gerät. Bis dahin liest Jarvis andere Geräte nur über das Monitoring.
3. **Nicht auf den Pi**, solange dort Vaultwarden läuft.
4. **Ziel: ein Homeserver, der mehrere Aufgaben bündelt:** Jarvis, Monitoring, Mediathek, Backup-Ziel. So deckt **eine** Anschaffung den Jarvis-Host und das geplante NAS ab.

### G5 · Rollen der Geräte (Zielbild)
| Gerät | Rolle | Grundsatz |
|---|---|---|
| Mini-Dell (HA) | Smarthome und Sprach-Pipeline | Nur Smarthome, keine fremden Schlüssel |
| Pi 5 | Netzwerk-Rand: Tunnel, Vaultwarden | Klein und gehärtet halten |
| Homeserver (neu) | Jarvis, Monitoring, Wissens-Sync, Medien, Backups | Das „Gehirn“ und der Speicher |
| Gaming-PC | Arbeitsplatz, bei Bedarf GPU-Helfer | Keine Pflicht-Komponente |
| Bambu H2D | Drucker mit Kamera | Angebunden über HA |

### G6 · Claude: Abo oder API-Key?
- Heute nutzt Jarvis dein Abo über die Claude-Code-CLI. **Die Abo-Limits teilt er sich mit deinen eigenen Claude-Sessions** auf PC, HA und Pi. Opus-Briefings zweimal täglich konkurrieren also mit deiner Arbeit.
- Das Agent SDK (Umbau WP7) ist laut Doku für API-Keys vorgesehen. Ob ein privater Dauerdienst mit Abo-Login zulässig ist, prüfen wir in den aktuellen Nutzungsbedingungen.
- Mit einem API-Key wird nach Verbrauch abgerechnet. v3 protokolliert den Verbrauch bereits (`token_usage`), daraus lassen sich die Kosten hochrechnen.
- **Empfehlung:** erst den Verbrauch auswerten, dann entscheiden. Eine Mischform ist möglich (z. B. API-Key nur für Jarvis).

### G7 · Offene Grundsatzfragen an Hakan ⚪
1. Welches Budget ist für Hardware grob drin, einmalig und pro Monat?
2. Welches Claude-Abo hast du (Pro oder Max), und stößt du heute an die Limits?
3. Gefällt dir die Idee eines Homeservers, der Jarvis-Host und NAS zugleich ist?
4. Was ist dir am wichtigsten: zentrale Steuerung, Film-Erlebnis (HUD und Stimme), ein proaktiver Helfer oder das Gedächtnis?
5. Wie wichtig ist Sprache in den Räumen, verglichen mit Sprache am Schreibtisch und am Handy?

---

## 6. Lösungskonzept 🟡

### 6.1 Gesamtbild
```mermaid
flowchart TB
    subgraph Oberflaechen
        HUD["HUD (PC + Handy)"]
        TG["Telegram"]
        VOICE["Mikrofon / Lautsprecher"]
        CC["Claude Code am PC"]
    end
    subgraph Core["Jarvis Core (= v3, ausgebaut)"]
        AGENT["Agent + Skills + Tier-System"]
        MEM["Gedächtnis"]
        EVT["Ereignisse / Monitoring"]
    end
    subgraph Welt["Geräte"]
        HA["Home Assistant"]
        PI["Pi 5 / Docker"]
        PC["Gaming-PC"]
        PR["Bambu H2D + Kamera"]
        NAS["NAS (später)"]
    end
    HUD & TG & VOICE --> AGENT
    CC -. "dieselben MCP-Tools" .-> Welt
    AGENT <--> MEM
    AGENT -->|MCP| HA & PI & PC & NAS
    HA --> PR
    Welt -->|Ereignisse| EVT --> AGENT
```

### 6.2 Bausteine
| Baustein | Vorschlag | Alternativen | Status | Entscheidung |
|---|---|---|---|---|
| **Core** | Jarvis v3 ausbauen | Neubau | 🟡 | [ADR-0002](docs/adr/0002-jarvis-v3-wird-core.md) |
| **Rolle von HA** | HA bleibt Smarthome-Zentrale; Jarvis greift nur über MCP/API zu | Alles in HA | 🟡 | [ADR-0001](docs/adr/0001-ha-bleibt-smarthome-zentrale.md) |
| **Standort Core** | siehe G4: jetzt HA-Add-on, Ziel eigener Homeserver; nicht auf den Pi | Pi 5, Mini-PC, NAS | 🟡 | offen |
| **Claude-Anbindung** | Agent SDK statt CLI-Prozess (v3-WP7); Auth-Frage siehe G6 | CLI behalten | ⚪ | offen (Abo vs. API-Key) |
| **Zentraler Zugang (F2)** | Stufe 1: Claude Code am PC bekommt MCP/SSH zu HA und Pi. Stufe 2: gleiche Tools im Core | Remote-Sessions je Gerät | 🟡 | – |
| **Gedächtnis (F3)** | SQLite bleibt für Gespräche/Fakten; Obsidian-Vault als Wissensbasis, Jarvis liest/schreibt per Tool | Nur SQLite; nur Obsidian | 🟡 | – |
| **Ereignisse (F8)** | HA-Ereignisse (WebSocket) → Core entscheidet, ob er meldet | HA-Automation ruft Jarvis auf | ⚪ | – |
| **Monitoring (F4)** | Leichtes Tool auf dem Pi (Beszel/Uptime Kuma), Alarme an den Core | Prometheus + Grafana | ⚪ | – |
| **HUD (F5)** | Neue PWA als weiteres Interface; Admin-Dashboard bleibt | Desktop-App (Tauri) zusätzlich | ⚪ | Design-Konzept fehlt |
| **Freigaben im HUD** | ⚪ Telegram bleibt einziger Freigabe-Kanal oder HUD bekommt Freigaben mit eigener Absicherung | – | ⚪ | – |
| **Voice (F6)** | HA-Assist-Pipeline (Whisper + Piper + Wake-Word), Core als Konversations-Agent; WiiM als Lautsprecher | eigene Pipeline im Core; GPU-TTS am PC für Film-Stimme | ⚪ | – |
| **3D-Druck (F7)** | `ha-bambulab` in HA, Kamera über HA/go2rtc, Snapshots an Claude (Vision) | Obico | 🟡 | – |
| **Externer Zugriff** | Bestehenden Tunnel nutzen, **alle** veröffentlichten Dienste hinter Cloudflare Access (HA, Vaultwarden-Admin, später HUD) | Tailscale statt öffentlicher Hostnamen | ⚪ | – |
| **Backup (Q7)** | Ein gemeinsames Backup-Konzept für HA, Pi, Vaultwarden und Jarvis-DB; Ziel außer Haus | NAS abwarten | ⚪ | – |
| **Telegram-Infobot (Pi)** | ⚪ in Jarvis aufgehen lassen oder getrennt | – | ⚪ | Frage 14 |
| **Medien (F11)** | NAS mit Jellyfin, Backup-Ziel für HA | Medienserver auf PC | ⚪ | – |
| **Lokale KI (F12)** | Erst messen, was lokal laufen muss; PC-GPU zuerst nutzen | Dedizierte Hardware | ⚪ | – |

---

## 7. Abgrenzung 🟡
Was Jarvis **nicht** tun soll:
- Keine Smarthome-Automationen ersetzen: Licht, Heizung und Sicherheit laufen weiter in HA.
- Keine Aktionen der Stufen T3/T4 (z. B. Löschen, Backups, Shell) ohne ausdrückliche Bestätigung.
- ⚪ weitere Grenzen?

---

## 8. Von Konzept zu Roadmap
1. Abschnitte von 🟡/⚪ auf 🟢 bringen (gemeinsam, abschnittsweise).
2. Aus den abgestimmten Anforderungen (F/Q) und Bausteinen werden Phasen der [Roadmap](docs/03-roadmap.md) gebildet.
   Jede Phase nennt die Anforderungen, die sie erfüllt.
3. Jede Phase wird in [Tasks](TASKS.md) zerlegt.
4. Größere Entscheidungen werden als ADR festgehalten und hier in 6.2 verlinkt.

## Änderungshistorie
| Version | Datum | Änderung |
|---|---|---|
| 0.1 | 2026-12-20 | Erster Entwurf aus Bestandsaufnahme (HA-Export, v3-Analyse) |
| 0.2 | 2026-12-20 | Pi-Bestandsaufnahme in Ausgangslage; Bausteine Backup und Telegram-Infobot ergänzt |
| 0.4 | 2026-12-20 | F6/F7 auf „später“ (Entscheidung Hakan); Recherche Architekturmuster verlinkt |
| 0.3 | 2026-12-20 | Neuer Abschnitt 5 Grundsatzfragen (Machbarkeit, Hardware, Standort, Geräterollen, Abo/API); Abschnitte 5–7 → 6–8 |
