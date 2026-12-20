# Inventar (Ist-Zustand)

> ❓ = noch auszufüllen. Diese Infos brauchen wir für Architekturentscheidungen.

## Gaming-PC
- OS: Windows 11 Pro for Workstations
- CPU / RAM: AMD Ryzen 5 5600X (6 Kerne / 12 Threads), 32 GB RAM
- GPU: AMD Radeon RX 6800 XT, 16 GB VRAM (lokale KI: Ollama nativ unter Windows; ROCm in WSL2 für diese Karte nach bisherigem Stand nicht offiziell)
- Speicher: Patriot P300 512 GB SSD, Vi3000 2 TB SSD, Toshiba 1 TB HDD
- WSL2: vorhanden
- Erfasst: 2026-12-20
- Rolle heute: Entwicklung (VS Code + Claude Code), Videobearbeitung (FPV), Gaming, Modding
- Läuft: nur bei Nutzung

## Mini-Dell (HAOS) ✅
> Details: `exports/HA-export/SYSTEM-OVERVIEW.md`
- Intel Core i5-6500T (4 Kerne), 7,6 GB RAM, 234 GB SSD (10 % belegt), Last ~0,2
- HAOS 18.4, Core 2026.11.3 (Update offen), IP 192.168.178.24, Hostname `homeassistant`
- Funk: Zigbee (Ember, Zigbee2MQTT), Thread (OTBR), Matter; kein Z-Wave
- 64 Geräte, 262 Entitäten, 30 Automationen, keine Kameras, keine Energiesensoren
- Add-ons: SSH, Claude Terminal, Jarvis v3 (Port 8098→8099), Jarvis Web-UI (gestoppt), Mosquitto, Zigbee2MQTT, Matter, OTBR, Piper, Samba, Spotify Connect, File editor
- MCP: HA-Integration `mcp_server` aktiv; `/config/.mcp.json` mit homeassistant, jarvis-memory, spotify
- Voice: keine Assist-Pipeline, kein Whisper, kein Wake-Word, keine Satelliten
- Extern: über den Cloudflare Tunnel des Pi unter `ha.hakan-bulut.de` (im HA-Export nicht erkannt)
- Backups: täglich, lokal, ~1,5 GB, **kein Offsite**
- Endgeräte: Pixel 8 Pro, iPad (Companion App); Lautsprecher: WiiM Amp (WZ), WiiM Sound Lite; Android TV
- Jarvis v3: Code in `/config/jarvis-v3`, Telegram + Web → `../KI-Server/legacy/jarvis-prototype/OVERVIEW.md`
- Läuft: immer

## Raspberry Pi 5 ✅
> Details: `exports/pi5-export/PI5-Bestandsaufnahme.md`
- Pi 5, 8 GB RAM, aktiver Lüfter, 5-A-Netzteil, kein Throttling
- **Läuft von einer 512-GB-SD-Karte** (Samsung, 2023), ~0,85 GB/Tag Schreiblast, kein SSD
- **Nur WLAN** (192.168.178.73, Hostname `pi5`), LAN-Port ungenutzt; einmal WLAN-Firmware-Absturz
- Raspberry Pi OS (Debian 12 bookworm) **mit Desktop**, Kernel 6.12.119, seit 2026-12-20 aktuell, keine Auto-Updates
- Zeitzone Europe/London (!), Locale en_GB
- Docker 29.10.2 / Compose 5.8.1, `cgroup_disable=memory` (kein RAM-Monitoring pro Container)
- Container: Vaultwarden 1.37.5, cloudflared 2026.12.2, Portainer 2.45.6 (Port 9443, LAN), Telegram-Infobot (Python, eigener Bot)
- Inaktive Projekte: FPV-Crash-Counter (Flask), glance (Dashboard); Ollama 0.1.43 ohne Modelle
- Sicherheit: keine Host-Firewall, SSH mit Passwort-Login, `NOPASSWD` sudo, kein fail2ban
- Backups: nur manuell, auf derselben SD-Karte (+ eine Vaultwarden-Kopie auf dem PC)
- Entwicklung: Claude Code nur über VS Code Remote-SSH, Python 3.11, kein Node.js
- Reserven: ~5,4 GB RAM frei; Monitoring und ein Node.js-Dienst problemlos, Piper gut, Whisper nur `tiny`/`base`
- Läuft: immer

## Bambu Lab H2D
- Verbindung: Cloud (Bambu Studio über die Bambu-Cloud, Stand 2026-12-20)
- Kamera: integriert, Livebild über die Integration `ha-bambulab` möglich
- Läuft: nur beim Drucken

## Netzwerk
- Router: FritzBox, Netz 192.168.178.0/24, Gateway/DNS .1
- Feste IPs / DHCP-Reservierungen: ❓
- VLANs: ❓
- Externer Zugriff: Cloudflare Tunnel (Container auf dem Pi), Domain `hakan-bulut.de`, remote verwaltet im Zero-Trust-Dashboard
  - `pi.hakan-bulut.de` → Vaultwarden (`/admin` nur per `ADMIN_TOKEN` geschützt; von außen abschalten geplant, T-078)
  - `ha.hakan-bulut.de` → Home Assistant 192.168.178.24:8123 (kein Cloudflare Access erkennbar)
- Altlast: DuckDNS-Cron `wolke0221.duckdns.org` auf dem Pi, schlägt fehl (502)
- VPN (Tailscale, WireGuard): ❓

## Geplant
- NAS / Medienserver (FPV-Aufnahmen, Filme → TV)
- Eventuell eigene KI-Hardware
