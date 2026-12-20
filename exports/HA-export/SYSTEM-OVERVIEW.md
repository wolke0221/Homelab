# Home Assistant System-Übersicht

> Erstellt: 2026-12-20 | Quelle: Live-System via Supervisor-API + Dateisystem
> Zweck: Vollständige Bestandsaufnahme für externe Claude-Session (Jarvis-Migration)

---

## 1. Hardware & OS

| Eigenschaft | Wert |
|---|---|
| Gerätemodell | Generic x86-64 (Bare Metal, kein VM) |
| CPU | Intel Core i5-6500T @ 2.50 GHz, 4 Kerne |
| RAM | 7.6 GB (1.8 GB used, 5.7 GB available) |
| Swap | 2.5 GB (16 KB used) |
| Speicher | 234 GB SSD (Micron MTFDDAK256TBN), 23.8 GB belegt (10%), 200.6 GB frei |
| Disk Life Time | Nicht gemeldet |
| HAOS | 18.4 (aktuell) |
| Core | 2026.11.3 (Update auf 2026.12.2 verfügbar) |
| Supervisor | 2026.12.4 |
| Docker | 29.8.2 |
| Kernel | 6.18.58-haos |
| OS Agent | 1.14.0 |
| AppArmor | 3.1.7 |
| Architektur | amd64 |
| Boot-Slots | A: 18.4 (booted, good), B: 18.3 (inactive, good) |
| Uptime | 20 Tage (Stand: 2026-12-20) |
| Load Average | 0.24 / 0.16 / 0.10 |
| Startup Time | ~1 Sekunde |
| Channel | stable |
| Supported | Ja |

---

## 2. Netzwerk

| Eigenschaft | Wert |
|---|---|
| Interface | eno1 (Ethernet) |
| IPv4 | 192.168.178.24/24 (DHCP/Auto) |
| Gateway | 192.168.178.1 |
| DNS | 192.168.178.1 (FritzBox) |
| IPv6 | Aktiv (Auto, mehrere Adressen) |
| Hostname | homeassistant |
| mDNS | Aktiv |
| LLMNR | Aktiv |
| Internet | Ja |
| NTP | Synchronisiert |
| Timezone | Europe/Berlin |

**Externer Zugriff:** Kein Nabu Casa, kein Cloudflare Tunnel, kein Reverse Proxy erkennbar. `http:`-Config hat `trusted_proxies` für private Netze (172.16.0.0/12, 192.168.0.0/16) und `use_x_forwarded_for: true` — vermutlich lokaler Zugriff + ggf. Addon-Proxying.

**Feste IP:** Wahrscheinlich per FritzBox-Reservierung (DHCP-auto, aber immer .24). Keine statische Konfiguration in HAOS.

---

## 3. Add-ons

| Name | Slug | Version | Status | Ports | Zweck |
|---|---|---|---|---|---|
| Advanced SSH & Web Terminal | a0d7b954_ssh | 24.2.1 | started | 22/tcp | SSH + Terminal |
| Claude Terminal | e498daa1_claude_terminal | 2.7.0 | started | 7681/tcp | Claude Code CLI, Entwicklung |
| File editor | core_configurator | 6.3.1 | started | — | Browser-Datei-Editor |
| Get HACS | cb646a50_get | 1.3.1 | stopped | — | HACS Installer (einmalig) |
| Jarvis v3 | local_jarvis-v3 | 3.0.0 | started | 8099→8098 | KI-Assistent (Node.js, Telegram, Web) |
| Jarvis Web-UI | local_jarvis-webui | 1.1.1 | stopped | — | Separates Web-Frontend |
| Matter Server | core_matter_server | 9.3.0 | started | 5580 (intern) | Matter-Protokoll |
| Mosquitto broker | core_mosquitto | 7.1.3 | started | 1883, 1884, 8883, 8884 | MQTT Broker |
| OpenThread Border Router | core_openthread_border_router | 3.4.0 | started | 8080, 8081 (intern) | Thread-Netzwerk |
| Piper | core_piper | 2.5.4 | started | 10200 (intern) | Text-to-Speech |
| Samba share | core_samba | 12.11.0 | started | — | SMB/CIFS Dateifreigabe |
| Spotify Connect | a0d7b954_spotify | 0.19.0 | started | — | Spotify-Wiedergabe am HA-Gerät |
| Studio Code Server | a0d7b954_vscode | 7.2.0 | stopped | — | VS Code im Browser |
| Zigbee2MQTT | 45df7312_zigbee2mqtt | 2.14.4-1 | started | 8485 | Zigbee-Gateway |

**Autostart:** Alle mit `boot=auto` starten bei Reboot automatisch.

---

## 4. Integrationen

| Integration | Einträge | Zweck |
|---|---|---|
| mobile_app | 2 | Companion Apps: Pixel 8 Pro, iPad von Hakan |
| template | 2 | Template-Sensoren (Temp Delta, Zuhause Robust) |
| wiim | 2 | WiiM Sound Lite + WiiM Amp (Multiroom Audio) |
| homekit_controller | 2 | Aqara FP2 Präsenzsensoren (via HomeKit) |
| group | 2 | Präsenz-Gruppen (AZ, WZ) |
| mqtt | 1 | Mosquitto Broker → Zigbee2MQTT |
| spotify | 1 | Spotify (Account: hörkan) |
| philips_airpurifier_coap | 1 | Philips AC0950 Luftreiniger (Schlafzimmer) |
| androidtv_remote | 1 | Smart TV (Android TV Remote) |
| local_calendar | 1 | Jarvis-Kalender |
| linkplay | 1 | WiiM Sound Lite (Linkplay-Protokoll) |
| dlna_dmr | 1 | WiiM Amp (DLNA) |
| met | 1 | Wetter (Met.no) |
| mcp_server | 1 | MCP Assist Server (LLM-Integration) |
| google_translate | 1 | TTS (Google Translate) |
| govee_light_local | 1 | Govee LED (lokal) |
| radio_browser | 1 | Radio-Browser |
| sun | 1 | Sonnenstand |
| matter | 1 | Matter-Protokoll |
| thread | 1 | Thread-Netzwerk |
| otbr | 1 | OpenThread Border Router |
| hassio | 1 | Supervisor |
| go2rtc | 1 | go2rtc (Streaming) |
| backup | 1 | Backup-Integration |
| shopping_list | 1 | Einkaufsliste |
| analytics | 1 | HA Analytics |
| marketplace | 1 | HACS Marketplace |

**Coordinator-Hardware:** Zigbee via Ember-Adapter (Zigbee2MQTT), Thread via OpenThread Border Router. Kein Z-Wave.

---

## 5. Geräte & Entitäten

**Gesamt: 262 Entitäten, 64 Geräte**

### Entitäten pro Domain

| Domain | Anzahl | Anmerkung |
|---|---|---|
| sensor | 72 | Temperatur, Luftfeuchtigkeit, Batterie, Zigbee-Link-Qualität |
| binary_sensor | 33 | Bewegung, Präsenz, Tür/Fenster-Kontakte |
| automation | 30 | Heizung, Licht, Sicherheit, Routine |
| update | 26 | Firmware/Software-Updates |
| select | 19 | Zigbee-Konfigurationen (Color power-on behavior etc.) |
| light | 18 | Zigbee-Lampen (Nous E27 RGB) + Gruppen |
| switch | 16 | Steckdosen, DND-Schalter |
| button | 11 | Identifizieren-Buttons, Zigbee2MQTT Bridge |
| number | 7 | Konfigurationswerte |
| media_player | 6 | WiiM Amp, WiiM Sound Lite, Spotify, Smart TV |
| climate | 3 | Tado Thermostat X (AZ, WZ, SZ) |
| input_number | 3 | Helper-Variablen |
| zone | 2 | Home + ggf. weitere |
| device_tracker | 2 | Pixel 8 Pro, iPad |
| notify | 2 | Push an Pixel 8 Pro, iPad |
| fan | 1 | Philips Luftreiniger |
| calendar | 1 | Jarvis-Kalender |
| weather | 1 | Met.no |
| person | 1 | Hakan |
| conversation | 1 | Home Assistant Conversation Agent |
| tts | 1 | Google Translate TTS |
| todo | 1 | Einkaufsliste |
| event | 1 | — |
| input_boolean | 1 | Helper |
| scene | 1 | Arbeitszimmer Deckenlampe |
| remote | 1 | Smart TV |
| sun | 1 | — |

### Räume (Areas)

| Raum | Zugewiesene Geräte | Wichtigste Geräte |
|---|---|---|
| Arbeitszimmer | 6 | FP2 Präsenzsensor, Deckenlampe (2× Nous E27, Gruppe), Thermostat X |
| Wohnzimmer | 6 | FP2 Präsenzsensor, Deckenlicht (2× Nous E27, Gruppe), Thermostat X, WiiM Amp |
| Schlafzimmer | 5 | Deckenlampe (2× Nous E27, Gruppe), Nachttischlampe (OSRAM), Thermostat X, Philips Luftreiniger |
| Küche | 2 | Deckenlampe (2× Nous E27, Gruppe), Steckdose (SONOFF) |
| Flur | 2 | Deckenlampe (2× Nous E27, Gruppe), Aqara P1 Bewegungsmelder |
| ControlRoom | 1 | Zigbee2MQTT Bridge |
| Nicht zugewiesen | 42 | Diverse Zigbee-Konfig-Entitäten, Sensoren |

### Zigbee-Geräte (27)

- **Lampen:** 12× Nous E27 RGB (paarweise in 6 Gruppen für AZ, WZ, SZ, Küche, Flur) + 1× OSRAM LIGHTIFY (Nachttischlampe)
- **Thermostate:** 3× Tado Smart Radiator Thermostat X (AZ, WZ, SZ)
- **Bewegungssensoren:** 2× eWeLink Motion, 1× Aqara P1 Motion (Flur)
- **Tür/Fenster-Kontakte:** 4× SONOFF Contact (Fenster AZ, WZ, SZ + Haustür)
- **Temperatur-Sensor:** 1× SONOFF (mit Display)
- **Steckdose:** 1× SONOFF Zigbee Smart Plug (Küche)
- **Präsenzsensoren:** 2× Aqara FP2 (AZ + WZ, via HomeKit Controller)

### Kameras

Keine Kameras konfiguriert.

### Mediaplayer

- WiiM Amp (Wohnzimmer) — Multiroom Audio
- WiiM Sound Lite — Multiroom Audio
- Spotify — Cloud
- Smart TV (Android TV) — aktuell unavailable

### Energie-Sensoren

Keine dedizierten Energie-Sensoren (kein Shelly, kein Powermeter erkennbar).

---

## 6. Automationen, Skripte, Szenen

### Automationen: 30 (25 aktiv, 5 deaktiviert)

| Automation | Status | Letzte Ausführung | Kategorie |
|---|---|---|---|
| Abwesenheit Heizung | on | 19.12.2026 | Klima |
| Raumheizung AZ | on | 19.12.2026 | Klima |
| Raumheizung WZ | on | 19.12.2026 | Klima |
| Nachtmodus Heizung | on | 19.12.2026 | Klima |
| Vorheizen SZ | on | 18.12.2026 | Klima |
| Fenster auf → Heizung aus | on | 19.12.2026 | Klima |
| ΔT | on | 18.12.2026 | Klima |
| SZ Licht Logik (Pro) - Robust | on | 19.12.2026 | Licht |
| Küche Präsenzlicht | on | 19.12.2026 | Licht |
| Sofa Präsenzlicht | on | 19.12.2026 | Licht |
| Arbeitszimmer PC-Licht bei Präsenz | on | 19.12.2026 | Licht |
| Flur Nachtlicht bei Bewegung | on | 19.12.2026 | Licht |
| WZ Nachtlicht bei Bewegung | on | 19.12.2026 | Licht |
| Feuchtigkeitswarnung | on | 19.12.2026 | Sensor |
| Batteriewarnung | on | nie ausgelöst | Sensor |
| Haustür Sicherheitsalarm | on | 12.12.2026 | Sicherheit |
| Zuhause ankommen | on | 19.12.2026 | Präsenz |
| Zuhause verlassen | on | 19.12.2026 | Präsenz |
| Spotify Transfer auf WiiM Amp bei Ankunft | on | 19.12.2026 | Audio |
| Wecker Montag-Freitag Good Morning | on | 18.12.2026 | Routine |
| Telegram Bot starten | on | 29.11.2026 | System |
| Update-Benachrichtigung | on | nie ausgelöst | System |
| Arbeitszimmer Deckenlicht bei Präsenz | off | 21.11.2026 | Licht |
| Anwesenheit Küche Licht_old | off | 06.04.2026 | Licht (alt) |
| Küchenlicht_Schrank_Bewegung | off | 21.11.2026 | Licht (alt) |
| PC Licht Mo-Fr 23:34 einschalten | off | 09.10.2026 | Licht (alt) |
| Aufwachen | off | 06.04.2026 | Routine (alt) |
| Handy lädt | off | 22.02.2026 | Routine (alt) |
| Schlafen | off | 09.12.2025 | Routine (alt) |
| SZ_Motion_Dim_Advanced | off | 18.12.2025 | Licht (alt) |

**Die 10 Wichtigsten im Detail:**

1. **Raumheizung AZ/WZ/SZ** — Regelt Tado-Thermostate basierend auf Präsenz (FP2) und Zeitplänen
2. **Fenster auf → Heizung aus** — SONOFF Fensterkontakte schalten Thermostat auf "off" bei offenem Fenster
3. **Nachtmodus Heizung** — Absenkung nachts (00:00 trigger)
4. **Abwesenheit Heizung** — Heizung runter wenn `person.hakan` nicht `home`
5. **SZ Licht Logik (Pro) - Robust** — Komplexe Schlafzimmer-Lichtsteuerung mit Bewegung/Präsenz
6. **Küche/Sofa Präsenzlicht** — FP2-basierte Lichtsteuerung pro Zone
7. **Zuhause ankommen/verlassen** — Präsenz-Routinen (Licht, Heizung, Musik)
8. **Haustür Sicherheitsalarm** — Benachrichtigung bei unerwarteter Türöffnung
9. **Spotify Transfer auf WiiM Amp** — Musik automatisch auf Lautsprecher bei Ankunft
10. **Wecker Good Morning** — Morgenroutine Mo-Fr um 6:30

### Skripte: 0

Keine HA-Skripte definiert (Jarvis übernimmt diese Rolle).

**Shell Commands** (configuration.yaml):
- `start_telegram_bot` → `/config/jarvis/bot/start-telegram-bot.sh` (Legacy v1?)
- `stop_telegram_bot` → `pkill -f telegram-claude-bot`
- `spotify_play` → `/config/scripts/spotify_play.sh`

### Szenen: 1

- Arbeitszimmer_Deckenlampe Scene 0

### Blueprints: Keine benutzerdefinierten

---

## 7. Dashboards

| Dashboard | URL | Modus |
|---|---|---|
| Übersicht | /lovelace | Storage |
| Karte | /map | Storage |

**Custom Cards:** Keine HACS-Frontend-Ressourcen installiert (Standard-Cards).

---

## 8. HACS

HACS ist installiert (Get HACS Addon vorhanden, `marketplace`-Integration aktiv).

**Installierte Custom Components:**
- `philips_airpurifier_coap` — Philips Luftreiniger Steuerung via CoAP

**Installierte Frontend-Komponenten:** Keine

**Hinweis:** Das HACS v2 Repository-Storage (`hacs.repositories.v2`) existiert nicht — HACS wurde möglicherweise nach der Installation nicht aktiv genutzt oder das Storage-Format ist anders.

---

## 9. Voice / Assist

| Eigenschaft | Status |
|---|---|
| Assist Pipelines | Nicht konfiguriert (kein Storage vorhanden) |
| Conversation Agent | Home Assistant (Standard) — Status: unknown |
| STT Engine | Konfiguriert in Jarvis: Whisper (Modell: small) — kein HA-Whisper-Addon installiert |
| TTS Engine | Google Translate TTS (HA), Piper-Addon installiert (thorsten-high in Jarvis-Config) |
| Wake Word | Nicht konfiguriert |
| Voice-Hardware | Keine Satelliten (kein Wyoming, kein ESP32, kein Atom Echo) |
| Sprache | Deutsch |

**Piper-Addon** ist installiert und gestartet (Port 10200 intern), wird aber vermutlich nur von Jarvis v3 genutzt, nicht über die HA Assist Pipeline. Die Jarvis-Config referenziert `piper` mit `thorsten-high` (deutsche Stimme).

**Whisper** ist nicht als HA-Addon installiert — in der Jarvis-Config steht `whisper` mit Modell `small`, aber es ist unklar ob/wo Whisper tatsächlich läuft (möglicherweise geplant, nicht implementiert).

---

## 10. LLM/KI-Integrationen

### Aktive LLM-Nutzung

| Was | Details |
|---|---|
| **Jarvis v3** | Claude CLI (Pro-Abo, OAuth), Modelle: Opus 4.6 (Newsletter, Deep Research), Sonnet 4.6 (Standard), Haiku 4.5 (Kalender, Librarian) |
| **Claude Terminal** | Claude Code CLI (Addon), Entwicklung und System-Admin |
| **MCP Server (Assist)** | HA-Integration `mcp_server` aktiv — exponiert HA-Entitäten für LLMs |

### MCP-Server (3 konfiguriert in `/config/.mcp.json`)

| Server | Transport | Zweck |
|---|---|---|
| homeassistant | ha-mcp Binary | HA-Steuerung (States, Services, Automations) |
| jarvis-memory | Node.js (server.js) | Memory, Facts, Recall, Media |
| spotify | Node.js | Spotify-Steuerung |

### Weitere LLM-Dienste

Keine OpenAI-, Ollama-, Google- oder andere LLM-Integrationen erkennbar. Alles läuft über Anthropic Claude (Pro-Abo).

---

## 11. Benachrichtigungen

| Dienst | Ziel |
|---|---|
| notify.pixel_8_pro | HA Companion App (Android) |
| notify.ipad_von_hakan | HA Companion App (iPad) — aktuell unavailable |
| Telegram | Jarvis v3 Bot (Polling-Modus, User-ID: 254718687) |

Jarvis sendet Newsletter, Alerts und Interaktionen via Telegram. HA-Automationen nutzen die Companion-App-Notify-Dienste (Pixel 8 Pro primär).

---

## 12. Datenhaltung

### Recorder

| Eigenschaft | Wert |
|---|---|
| DB-Typ | SQLite (Standard) |
| Pfad | `/config/home-assistant_v2.db` |
| Größe | 267 MB |
| purge_keep_days | Standard (10 Tage, nicht explizit konfiguriert) |
| Konfiguration | Keine recorder:-Section in configuration.yaml |

### InfluxDB / Grafana

Nicht installiert.

### Backups

| Eigenschaft | Wert |
|---|---|
| Anzahl | 11 Backups gespeichert |
| Typ | Automatisch (partial) |
| Häufigkeit | Täglich |
| Größe | ~1.5 GB pro Backup |
| Letztes Backup | 2026-12-19 |
| Ziel | Lokal (Standard /backup) |
| Offsite-Backup | Nicht erkennbar (kein NAS-Mount, kein Cloud-Ziel) |

---

## 13. Zugriffsmöglichkeiten

| Zugang | Details |
|---|---|
| **SSH** | Advanced SSH & Web Terminal (Port 22) |
| **Samba** | Aktiv (User: Hakan), Shares: config, backup, media, share, ssl, app_configs, local_apps |
| **Web-UI** | Port 8123 (lokal) |
| **Claude Terminal** | Port 7681 (Web-Terminal) |
| **Jarvis Web** | Port 8098 (extern) → 8099 (intern), Bearer-Token-Auth |
| **Jarvis Telegram** | Polling-basiert (kein Webhook) |
| **MQTT** | Ports 1883 (plain), 1884, 8883 (TLS), 8884 |
| **REST API** | Standard HA API auf Port 8123, trusted_proxies konfiguriert |
| **Zigbee2MQTT** | Web-UI auf Port 8485 |

---

## 14. Bekannte Probleme

### Unavailable/Unknown Entitäten: 46

**Nach Kategorie:**

1. **iPad von Hakan (10 Entitäten)** — Companion App meldet sich nicht (Audio Output, BSSID, Storage, etc. alle unavailable). iPad vermutlich offline oder App nicht im Hintergrund aktiv.

2. **Zigbee Select/Switch/Button "unknown" (25+ Entitäten)** — `color_power_on_behavior`, `do_not_disturb`, `identifizieren`-Buttons für fast alle Zigbee-Lampen. Das sind Zigbee2MQTT-Konfigurations-Entitäten die "unknown" melden — normal bei Nous-Lampen die diese Features nicht aktiv reporten. Kein echtes Problem.

3. **Smart TV unavailable (2)** — media_player.smart_tv und remote.smart_tv. TV ist aus oder nicht im Netzwerk.

4. **Google Translate TTS unknown** — `tts.google_translate_en_com` im Status "unknown". Möglicherweise nicht korrekt initialisiert.

5. **Conversation Agent unknown** — `conversation.home_assistant` im Status "unknown". Assist Pipeline nicht konfiguriert.

6. **Zigbee2MQTT Bridge Restart Button unknown** — Zigbee2MQTT-interne Entität.

### Auth-Incidents (Jarvis)

5 `auth_error_in_text` Incidents — OAuth-Token war abgelaufen. **Am 2026-12-20 gefixt** (frische Credentials kopiert).

### Sonstiges

- **HA Core Update verfügbar:** 2026.11.3 → 2026.12.2
- **Aqara P1 Bewegungsmelder (Flur):** Batterie leer, Ersatz bestellt (Nov 2026 — ggf. schon da?)
- **FP2 Flur:** Muss neu konfiguriert werden (bekanntes offenes Thema)
- **Legacy Shell Commands:** `start_telegram_bot` und `stop_telegram_bot` in configuration.yaml verweisen auf `/config/jarvis/bot/` — das ist vermutlich Jarvis v1/v2 Legacy. Jarvis v3 hat eigenen Telegram-Handler.

---

## 15. Vorbereitung 3D-Drucker

| Check | Ergebnis |
|---|---|
| Bambu Lab Integration (ha-bambulab) | Nicht installiert |
| HACS Custom Component | Nicht vorhanden |
| Bambu Lab H2D im Netzwerk | Keine Hinweise (keine mDNS-Einträge, keine Geräte) |

**Fazit:** Noch keine Vorbereitung für 3D-Drucker. Die Bambu-Lab-Integration kann über HACS nachinstalliert werden sobald ein Drucker vorhanden ist.

---

## 16. Ressourcen-Reserven

| Ressource | Aktuell | Reserve | Einschätzung |
|---|---|---|---|
| CPU | Load 0.24 (4 Kerne) | ~90% idle | Viel Luft |
| RAM | 1.8 GB von 7.6 GB | 5.7 GB frei | Genug für Whisper + weitere Addons |
| Disk | 23.8 GB von 234 GB | 200.6 GB frei | Kein Problem |
| Swap | 16 KB von 2.5 GB | Praktisch ungenutzt | Gut |

**Einschätzung:** Der i5-6500T mit 8 GB RAM hat deutliche Reserven. Whisper (small/medium-Modell), weitere Piper-Stimmen und mehrere zusätzliche Addons sind problemlos möglich. Für Whisper large-v3 oder Ollama mit einem 7B-Modell wird es eng beim RAM — hier wäre ein Upgrade auf 16 GB sinnvoll. Die SSD hat noch 200 GB frei, also kein Engpass.

---

## 17. Empfehlungen

### Risiken

1. **Kein Offsite-Backup.** Backups liegen nur lokal auf derselben SSD. Bei Festplattenausfall sind System UND Backups weg. Empfehlung: Backup-Ziel auf NAS/Cloud konfigurieren.

2. **HA Core Update ausständig** (2026.11.3 → 2026.12.2). Sicherheitsupdates zeitnah einspielen.

3. **Claude Auth ist fragil.** OAuth-Tokens laufen regelmäßig ab und müssen manuell erneuert werden. Der automatische Refresh hat nicht gegriffen. Langfristige Lösung: API-Key statt OAuth, oder robusterer Token-Refresh.

4. **42 Geräte ohne Area-Zuweisung.** Erschwert die Übersicht und Automatisierung.

### Aufräumbedarf

5. **Legacy Shell Commands** in configuration.yaml (`start_telegram_bot`, `stop_telegram_bot`, `spotify_play`) — stammen aus Jarvis v1/v2 und sind vermutlich nicht mehr nötig.

6. **5 deaktivierte Automationen** aus 2025/Anfang 2026 — wenn sie nicht mehr gebraucht werden, löschen statt deaktiviert lassen.

7. **Google Translate TTS** neben Piper — eines davon reicht. Piper (lokal) ist besser für Latenz und Datenschutz.

### Verbesserungen

8. **Assist Pipeline einrichten** — Piper ist installiert, Conversation Agent existiert, aber keine Pipeline konfiguriert. Eine Pipeline würde Voice-Steuerung über Companion App ermöglichen.

9. **Recorder optimieren** — 267 MB bei Standard-Einstellungen. Mit `include/exclude`-Listen und angepasstem `purge_keep_days` könnte die DB kleiner und schneller sein.

10. **HACS aktiver nutzen** — Nur ein Custom Component installiert. Cards wie `mushroom`, `auto-entities` oder `mini-graph-card` würden die Dashboards deutlich verbessern.

11. **Energie-Monitoring** — Keine Energiesensoren. Mit einem Shelly 3EM oder ähnlichem könnte das HA Energy Dashboard genutzt werden.
