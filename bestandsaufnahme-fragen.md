# Fragen zur Bestandsaufnahme

| # | Frage | Warum wichtig | Antwort |
|---|---|---|---|
| 1 | Wie viel RAM hat der Pi 5, SD oder NVMe? | Kann er Jarvis Core + Monitoring tragen? | ✅ 8 GB, SD-Karte, nur WLAN. Leistung reicht, SD und WLAN sind für 24/7 schwach |
| 2 | Welche GPU hat der Gaming-PC? | Lokale STT/TTS/LLM möglich? | ✅ RX 6800 XT, 16 GB VRAM (inventar.md) |
| 3 | Specs Mini-Dell? | Reserven für weitere HA-Add-ons (Whisper, Piper)? | ✅ i5-6500T, 7,6 GB RAM, 234 GB SSD, viel Reserve |
| 4 | Wie ist der Jarvis-Prototyp gebaut? | Bestimmt den Migrationspfad | ✅ HA-Add-on, Node.js, Claude CLI, siehe ../KI-Server/legacy/jarvis-prototype/OVERVIEW.md |
| 5 | Gibt es schon Voice-Hardware? | Phase 6 | ✅ Nein. Lautsprecher: WiiM Amp, WiiM Sound Lite |
| 6 | Bambu H2D: LAN-Modus oder Cloud? | Kamera-Zugriff, Latenz | ✅ Cloud; Druckstart vorerst von Hand (docs/workflows/3d-druck.md) |
| 7 | Budget für Claude? Bleibt es beim Abo (v3 nutzt OAuth) oder kommt ein API-Key? | v3 läuft heute über Abo-OAuth; Agent-SDK-Migration und Dauerbetrieb hängen davon ab | ✅ Abo (KONZEPT E2, E13, offene Frage 3) |
| 8 | Zugriff von unterwegs: nur Cloudflare oder zusätzlich Tailscale? | Sicherheit, Handy-App | teilweise: Tunnel existiert, HA und Vaultwarden sind ohne Cloudflare Access veröffentlicht |
| 9 | Welche Domain hängt am Cloudflare Tunnel? | HUD-Erreichbarkeit | ✅ `hakan-bulut.de` (pi., ha.) |
| 10 | Wie viele TB FPV-Material pro Jahr? | NAS-Dimensionierung | |
| 11 | Ist das Repo `Portfolio` öffentlich? | Offene Lücken sind dort dokumentiert | ✅ Privat. Der Klon lief über die gespeicherten GitHub-Zugangsdaten |
| 12 | Ist der Stand auf GitHub identisch mit `/config/jarvis-v3` auf HA? | Die Analyse basiert auf GitHub | ✅ Identisch (Abgleich mit HA-Export) |
| 13 | Soll Telegram der Approval-Kanal bleiben, wenn das HUD kommt? | HUD-Design, Sicherheit | ✅ Nein, die App löst Telegram ab (KONZEPT E9) |
| 14 | Telegram-Infobot auf dem Pi (Wetter, Aktien, News, Systemstatus): in Jarvis aufgehen lassen oder getrennt behalten? | Zwei Telegram-Bots mit überlappenden Aufgaben | |
| 15 | Wird der Desktop auf dem Pi gebraucht? | Ohne Desktop: mehr RAM, weniger Angriffsfläche | |
| 16 | Wird DuckDNS (`wolke0221.duckdns.org`) noch gebraucht? | Cron schlägt alle 5 min fehl | |
| 17 | Volume `Bitwarden` (alte Tresor-DB 2025-04): ist alles im aktuellen Tresor? | Erst dann löschen | |
