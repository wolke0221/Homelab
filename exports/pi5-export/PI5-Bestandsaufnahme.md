# PI-OVERVIEW – Raspberry Pi 5 „pi5“

Bestandsaufnahme für das Homelab-Projekt **„Jarvis“** (zentraler KI-Assistent).
Erstellt am **2026-12-20 ~00:10 (Systemzeit Europe/London)** durch eine Claude-Code-Session direkt auf dem Pi, **nur lesend**.
**Aktualisiert am 2026-12-20 ~00:40** nach System- und Container-Updates (siehe Abschnitt „Änderungen am 2026-12-20“ am Ende).
Secrets sind durch `[secret vorhanden]` ersetzt; bei Container-Umgebungsvariablen stehen nur die Namen.

**Kurzprofil:** Raspberry Pi 5 (8 GB), läuft von einer 512-GB-SD-Karte, nur WLAN, Raspberry Pi OS (Debian 12 Bookworm) mit Desktop.
Dienste: Vaultwarden + Cloudflare Tunnel (öffentlich unter `pi.hakan-bulut.de`), Portainer, ein Telegram-Bot (Docker), Ollama (nativ, ohne Modelle).
Home Assistant läuft **nicht** hier, sondern auf einem anderen Host im LAN (`192.168.178.24:8123`); der Tunnel dieses Pi veröffentlicht ihn aber.

---

## 1. Hardware

| Punkt | Wert |
|---|---|
| Modell | Raspberry Pi 5 Model B Rev 1.0 (Revision-Code `d04170` = 8 GB) |
| CPU | 4× Cortex-A76, aarch64, 1,5–2,4 GHz |
| RAM | 7,9 GiB; vor den Updates 2,5 GiB belegt / 5,4 GiB „available“, direkt nach dem Neustart 1,8 GiB belegt / 6,1 GiB „available“ |
| Swap | 200 MB Swapfile `/var/swap` (dphys-swapfile), 48 MB belegt; kein zram |
| Temperatur | 48,8 °C (geringe Last), 50,5 °C kurz nach dem Neustart |
| Throttling | `throttled=0x0` → kein Throttling und keine Unterspannung seit dem Boot |
| Netzteil | EXT5V = 5,10 V; `usb_max_current_enable=1` (5-A-Netzteil erkannt oder manuell gesetzt); keine Unterspannungsmeldungen in dmesg/Journal |
| Kühlung | PWM-Lüfter vorhanden (`pwmfan`, vermutlich offizieller Active Cooler oder Lüftergehäuse); bei der Messung Stufe 0/4, 0 RPM (passiv ausreichend) |
| Bootloader-EEPROM | 2025-05-08, laut `rpi-eeprom-update` aktuell (für den Kanal „default“) |

## 2. Speicher

| Gerät | Größe | Typ | Mount | Belegung |
|---|---|---|---|---|
| `mmcblk0` | 477,5 GB | **SD-Karte** (Hersteller-ID 0x1b = Samsung, Produktname „FF8S9“, Herstelldatum 08/2023) | – | – |
| `mmcblk0p1` | 512 MB | vfat | `/boot/firmware` | 78 MB (16 %) |
| `mmcblk0p2` | 477 GB | ext4 (`noatime`) | `/` | **15 GB von 470 GB (4 %)**, nach dem Löschen der Ollama-Modelle und dem Docker-Aufräumen (vorher 31 GB) |

- **Boot-Medium: SD-Karte.** Kein NVMe- und kein USB-Laufwerk angeschlossen.
- **Netzlaufwerke:** keine (keine NFS/CIFS/SSHFS/rclone-Mounts, nichts in `/etc/fstab`).
- **SMART:** `smartctl` und `nvme-cli` sind nicht installiert; SD-Karten melden ohnehin kein SMART und auch keinen `life_time`/`pre_eol_info` → **Gesundheit der Karte unbekannt.** Prüfen ließe sich das nur indirekt (Herstellertool, oder Karte gegen SSD tauschen).
- **Schreiblast:** in den 189 Tagen vor dem Neustart am 2026-12-20 ~160 GB geschrieben (≈ 0,85 GB/Tag), 3,6 GB gelesen.
- Große Verbraucher: `/var/lib/docker` (vor dem Aufräumen 9,3 GB, Images jetzt 0,74 GB), Ollama-Modelle wurden am 2026-12-20 vom Nutzer gelöscht (vorher 7,8 GB), systemd-Journal 1,0 GB (persistent auf der SD).
- `fstrim.timer` aktiv (wöchentlich), `e2scrub_all.timer` aktiv.

## 3. Betriebssystem

| Punkt | Wert |
|---|---|
| Distribution | Raspberry Pi OS auf Basis **Debian 12 (bookworm)**, 64-Bit; Debian führt bookworm inzwischen als `oldstable` |
| Kernel (läuft) | `6.12.119+rpt-rpi-2712` (seit dem Neustart am 2026-12-20) |
| Alte Kernel | `6.12.20` und `6.12.109` sind noch installiert (können per `apt autoremove` weg) |
| Uptime | Neustart am 2026-12-20 ~00:33 nach den Updates (davor 189 Tage seit 2026-06-13). Boots vor Juni 2026 endeten laut `last` mit „crash“ (unsauberes Herunterfahren, z. B. Stromausfall) |
| Last | 0,56 / 0,54 / 0,22 vor den Updates |
| Zeitzone / Locale | Europe/London, `en_GB.UTF-8`, WLAN-Regdom GB (NTP synchronisiert). Hinweis: Der Nutzer sitzt vermutlich in DE |
| Default-Target | `graphical.target` (Desktop läuft: lightdm, wayfire, wf-panel; Chromium, VLC und CUPS installiert) |
| Konfigurationsdateien | Beim Update am 2026-12-20 wurden für `/etc/xdg/labwc-greeter/autostart` und `environment` die Paketversionen übernommen (alte Dateien als `*.dpkg-old` gesichert). Für `rc.xml` blieb die alte Version erhalten, die neue liegt als `rc.xml.dpkg-dist` daneben. Das betrifft nur den Desktop-Anmeldebildschirm |
| Letzte Updates | **`apt full-upgrade` am 2026-12-20** mit anschließendem Neustart (davor 2026-10-26, 2025-08-17, 2025-04-21). Am 2026-10-26 wurde außerdem Apache2 entfernt |
| Ausstehende Updates | **keine** (vor dem 2026-12-20 waren es 139 Pakete, davon 67 Security) |
| Automatische Updates | **Nein.** `unattended-upgrades` ist nicht installiert; die `apt-daily*`-Timer aktualisieren nur die Paketlisten |
| Paketquellen | Debian bookworm (main/contrib/non-free), bookworm-security, bookworm-updates, archive.raspberrypi.com, download.docker.com |

## 4. Netzwerk

| Punkt | Wert |
|---|---|
| Hostname | `pi5` (kein FQDN) |
| Hauptinterface | **`wlan0`** (WLAN an einer FRITZ!Box 7430), IPv4 `192.168.178.73/24` per DHCP, Gateway `192.168.178.1` |
| LAN | `eth0` **DOWN/kein Kabel** |
| IPv6 | aktiv: ULA `fd2c:…` und **globale Adresse `2001:4dd2:53ab:…`** (per SLAAC/RA) |
| DNS | `192.168.178.1` (FRITZ!Box) + IPv6 der FRITZ!Box; kein lokaler DNS (kein Pi-hole/AdGuard) |
| Verwaltung | NetworkManager (Verbindung „preconfigured“) |
| Docker-Netze | `docker0` 172.17/16, `vaultwarden-net` 172.21/16, `portainer_default` 172.19/16, `telegram-infobot_default` 172.18/16 (die Altlasten `hassio` und `homeassitant_default` wurden am 2026-12-20 entfernt) |
| DHCP-Reservierung | unbekannt → in der FRITZ!Box unter Heimnetz → Netzwerk prüfen |

**Offene Ports (`ss -tulpn`):**

| Port | Bindung | Prozess | Bemerkung |
|---|---|---|---|
| 22/tcp | 0.0.0.0 + [::] | sshd | SSH |
| 9443/tcp | 0.0.0.0 + [::] | docker-proxy → Portainer | HTTPS-Web-UI, im LAN erreichbar |
| 11434/tcp | 127.0.0.1 | ollama | nur lokal |
| 631/tcp | 127.0.0.1/::1 | cupsd | nur lokal |
| 5353/udp + Zufallsport | alle | avahi-daemon | mDNS (`pi5.local`) |
| 546/udp | link-local | NetworkManager | DHCPv6-Client |
| diverse 127.0.0.1-Ports | lokal | VS Code Server / Claude Code | nur während Remote-Sessions |

**Firewall:** **keine Host-Firewall aktiv.** `ufw` ist nicht installiert; die INPUT-Policy für iptables/ip6tables steht auf `ACCEPT`; nftables enthält nur die von Docker generierten Ketten (FORWARD für IPv4 `drop`, für IPv6 `accept`). `DOCKER-USER` ist leer.
Ob die FRITZ!Box Ports weiterleitet oder IPv6-Freigaben für den Pi hat: **unbekannt** → in der FRITZ!Box unter Internet → Freigaben prüfen. Das ist relevant, weil ein DuckDNS-Cronjob existiert (siehe 8) und der Pi eine globale IPv6-Adresse hat.

## 5. Docker

- **Docker Engine 29.10.2**, **Compose v5.8.1** (Plugin), buildx 0.39.1, containerd 2.4.3, Storage-Treiber overlay2, cgroup v2 (Stand nach dem Update am 2026-12-20)
- Keine `/etc/docker/daemon.json` → **json-file-Logs ohne Größenbegrenzung**
- **Wichtig:** In der Kernel-Cmdline steht `cgroup_disable=memory` (Raspberry-Pi-Standard). Deshalb zeigt `docker stats` keinen RAM-Verbrauch, und **Memory-Limits für Container wirken nicht**. Behebung (nicht durchgeführt): `cgroup_enable=memory` in `/boot/firmware/cmdline.txt` anhängen und neu starten.

### Laufende Container (alle 4 laufen; keine gestoppten Container vorhanden)

| Container | Image / Version | Status | Ports | Restart | Mounts | Netz | Healthcheck |
|---|---|---|---|---|---|---|---|
| `vaultwarden` | `vaultwarden/server:latest` → **v1.37.5** (Image vom 2026-11-01) | neu erstellt am 2026-12-20 | 80/tcp nur intern | unless-stopped | bind `~/Vaultwarden/vaultwarden-data → /data` | vaultwarden-net | **healthy** |
| `cloudflared-tunnel` | `cloudflare/cloudflared:2026.12.2` (2026-12-17) | neu erstellt am 2026-12-20 | – | unless-stopped | – | vaultwarden-net | keiner |
| `portainer` | `portainer/portainer-ce:latest` → **2.45.6** (Image vom 2026-12-17) | neu erstellt am 2026-12-20 | **0.0.0.0:9443** | unless-stopped | Volume `portainer_portainer_data → /data`, **`/var/run/docker.sock`** (rw) | portainer_default | keiner |
| `mein-telegram-bot` | `telegram-infobot-telegram-bot` (lokal gebaut am 2025-04-14, **nicht neu gebaut**) | läuft seit dem Neustart am 2026-12-20 | – | unless-stopped | bind `~/Telegram-Infobot/bot_data → /app/data` | telegram-infobot_default | keiner |

**Environment-Variablen (nur Namen):**
- vaultwarden: `DOMAIN` (=`https://pi.hakan-bulut.de`), `SIGNUPS_ALLOWED` (=false), `ADMIN_TOKEN` [secret vorhanden, argon2-Hash], `WEBSOCKET_ENABLED` (=true), plus Image-Standards (`ROCKET_*`, `PATH`, `DEBIAN_FRONTEND`)
- cloudflared-tunnel: `PATH`, `SSL_CERT_FILE`; Tunnel-Token als Kommandozeilenargument `--token` [secret vorhanden], stammt aus `.env`
- portainer: `PATH`
- mein-telegram-bot: `TELEGRAM_TOKEN`, `STOCK_API_KEY`, `WEATHER_API_KEY`, `ADMIN_USER_ID` [secrets vorhanden], plus Python-Image-Standards

### Compose-Projekte

| Projekt | Compose-Datei | aktiv? | Bemerkung |
|---|---|---|---|
| vaultwarden | `~/Vaultwarden/docker-compose.yaml` (+ `.env`, 600) | ja | externes Netz `vaultwarden-net`; `ADMIN_TOKEN` steht direkt in der Compose-Datei (als Hash) |
| claudflare-tunnel | `~/Claudflare-Tunnel/docker-compose.yaml` (+ `.env`, 600, enthält `TUNNEL_TOKEN`) | ja | Ordnername mit Tippfehler „Claudflare“ |
| portainer | `~/portainer/docker-compose.yaml` | ja | |
| telegram-infobot | `~/Telegram-Infobot/docker-compose.yml` (+ `.env`, **644**) | ja | `build: .` aus lokalem Python-Code |
| fpv-crash-counter | `~/FPV-Crash-Counter/docker-compose.yml` | **nein** | Flask-App, Port 5000, `FLASK_ENV=development`, `restart: always`; Image entfernt (lässt sich mit `docker compose build` neu bauen), Daten-Volume ist noch vorhanden |
| glance | `~/glance/docker-compose.yml` | **nein** | glanceapp/glance, Port 8080, `privileged: true`, `pid: host`, docker.sock; Image nicht vorhanden |

### Ressourcen (`docker stats --no-stream`, vor den Updates gemessen)

| Container | CPU | RAM | Netz-I/O |
|---|---|---|---|
| vaultwarden | 0,00 % | nicht messbar (cgroup) | 2,5 MB / 1,6 MB |
| cloudflared-tunnel | 0,10 % | nicht messbar | 1,54 GB / 1,95 GB |
| portainer | 0,00 % | nicht messbar | 0,5 MB / 0 |
| mein-telegram-bot | 0,00 % | nicht messbar | 298 MB / 528 MB |

### Images, Volumes, Netzwerke (nach dem Aufräumen am 2026-12-20)
- **4 Images** (744 MB), alle in Benutzung: `cloudflare/cloudflared:2026.12.2`, `vaultwarden/server:latest`, `portainer/portainer-ce:latest`, `telegram-infobot-telegram-bot:latest`. Build-Cache: leer
- **3 Volumes:**
  - `portainer_portainer_data`: in Benutzung
  - `Bitwarden`: **nicht in Benutzung, bewusst behalten.** Enthält eine alte Vaultwarden/bitwarden_rs-Datenbank (`db.sqlite3`, `rsa_key.pem`, vom 2025-04-19, ~200 KB), also womöglich alte Tresordaten. Erst löschen, wenn der Nutzer bestätigt, dass alles im aktuellen Tresor ist
  - `fpv-crash-counter_db-data`: **nicht in Benutzung, bewusst behalten.** Enthält `crashes.db` der FPV-Crash-Counter-App
- **Netzwerke:** `bridge`, `host`, `none`, `vaultwarden-net`, `portainer_default`, `telegram-infobot_default`

## 6. Cloudflare Tunnel

- **Betrieb:** Docker-Container `cloudflared-tunnel` (Image `cloudflare/cloudflared:2026.12.2`, fester Tag in der Compose-Datei), `tunnel --no-autoupdate run --token …`
- **Remote verwalteter Tunnel** (Token-basiert): Die Ingress-Regeln liegen im **Cloudflare Zero Trust Dashboard**, nicht in einer lokalen `config.yml`. Es gibt keine lokale `credentials.json`.
- **Ingress-Regeln** (aus dem cloudflared-Log, Konfigurationsversion 8, Stand 2026-10-26):

| Hostname | Ziel |
|---|---|
| `pi.hakan-bulut.de` | `http://vaultwarden:80` (Docker-intern über `vaultwarden-net`) |
| `ha.hakan-bulut.de` | `http://192.168.178.24:8123` (Home Assistant auf **anderem Host** im LAN) |
| (Catch-all) | `http_status:404` |

- WARP-Routing: deaktiviert
- **Domain:** `hakan-bulut.de` (DNS bei Cloudflare)
- **Cloudflare Access davor?** Für `pi.hakan-bulut.de` **nein, soweit erkennbar**: `https://pi.hakan-bulut.de/admin` antwortet direkt mit HTTP 200 (Vaultwarden-Login), ohne Weiterleitung auf eine Access-Anmeldung. Für `ha.hakan-bulut.de` kam auf HEAD die Antwort 405 ohne Access-Header, also wahrscheinlich ebenfalls ohne Access. Endgültig klären lässt sich das nur im Zero Trust Dashboard unter Access → Applications.
- Verbindungen: Edge-Standorte DUS/FRA/LHR; gelegentliche QUIC-Timeouts (siehe 12). Nach dem Update am 2026-12-20 wurden 4 Verbindungen registriert (FRA/DUS), `pi.hakan-bulut.de/alive` antwortet mit 200.
- Kein Healthcheck und kein Metrics-Port konfiguriert.

## 7. Bitwarden / Vaultwarden

| Punkt | Wert |
|---|---|
| Variante | **Vaultwarden** (Rust-Reimplementierung), kein offizieller Bitwarden-Server |
| Version | **1.37.5** (Tag `latest`, Image vom 2026-11-01, Container erstellt am 2026-12-20; Status healthy) |
| Erreichbarkeit | nur über Cloudflare Tunnel: `https://pi.hakan-bulut.de` (öffentlich, `/alive` → 200). Kein Host-Port, im LAN also nicht direkt erreichbar |
| Datenbank | SQLite in `~/Vaultwarden/vaultwarden-data/` (1,6 MB gesamt; Dateien gehören root und haben Modus 644, `~` hat 700) |
| Registrierung | `SIGNUPS_ALLOWED=false` |
| **Admin-Panel aktiv?** | **ja** (`ADMIN_TOKEN` gesetzt, als argon2-Hash) und **öffentlich unter `/admin` erreichbar** |
| SMTP | nicht konfiguriert (auskommentiert) → keine Mails, keine E-Mail-2FA und keine Einladungen |
| WebSocket | aktiviert |
| **Backups** | **nur manuelle Sicherungen:** `~/backups/vaultwarden-2026-10-26.tar.gz` und `~/backups/vaultwarden-data-2026-12-20-0035.tar.gz` (Modus 600) auf derselben SD-Karte. Laut Nutzer wurde am 2026-12-20 außerdem eine Kopie auf dem PC abgelegt. Keine Automatisierung (kein Cron/Timer) |
| Altlasten | Die alten Images (`bitwardenrs/server`, `vaultwarden/server:1.33.2-rollback`) wurden am 2026-12-20 entfernt. Das Volume `Bitwarden` mit einer alten Datenbank vom 2025-04 ist noch vorhanden (siehe 5) |

## 8. Weitere Dienste (außerhalb von Docker)

**Nicht-Standard-Dienste (laufend):**
- `ollama.service`: **Ollama 0.1.43** (Version von 2024), lauscht auf 127.0.0.1:11434. **Keine Modelle mehr vorhanden** (llava, llava-phi3 und tinyllama am 2026-12-20 vom Nutzer gelöscht). Der Dienst läuft weiterhin; Paket bzw. Dienst ggf. ebenfalls entfernen.
- `docker.service` / `containerd.service`
- Desktop-Stack: `lightdm`, wayfire, `cups` + `cups-browsed`, `bluetooth`, `ModemManager`, `accounts-daemon`, `udisks2`, `triggerhappy`, `avahi-daemon`
- `wayvnc-control` ist enabled, VNC selbst läuft aber nicht
- Fehlgeschlagene Units: keine

**Cronjobs:**
- `pikan`: `*/5 * * * * ~/duckdns/duck.sh` → aktualisiert **`wolke0221.duckdns.org`** (Token im Skript [secret vorhanden]). **Die letzte Antwort war „502 Bad Gateway“**, das Update schlägt also derzeit fehl. Wofür DuckDNS noch gebraucht wird, ist unklar, vermutlich ein Überbleibsel aus der Zeit vor dem Cloudflare-Tunnel.
- root und andere Benutzer: keine eigenen Crontabs; `/etc/cron.*` enthält nur Standardjobs

**systemd-Timer:** nur Standards (apt-daily, apt-daily-upgrade, man-db, logrotate, dpkg-db-backup, e2scrub_all, fstrim, tmpfiles-clean). Keine User-Timer.

**Sonstiges:** `~/rpi-clone` (Git-Klon des Klon-Tools, Aug 2025). Nicht systemweit installiert und nicht automatisiert.

## 9. Zugriff & Sicherheit

**SSH (`sshd -T`):**

| Option | Wert |
|---|---|
| Port | 22 |
| PasswordAuthentication | **yes** (Passwort-Login erlaubt) |
| PubkeyAuthentication | yes |
| PermitRootLogin | without-password (root ist aber gesperrt, Status `L`) |
| KbdInteractiveAuthentication | no |
| X11Forwarding | yes |
| MaxAuthTries | 6 |

- **authorized_keys:** `/home/pikan/.ssh/authorized_keys` enthält 1 Schlüssel (ssh-ed25519, Kommentar „hakan-windows“). root hat keine.
- **Benutzer mit Login-Shell:** `root` (gesperrt), `pikan` (UID 1000)
- **sudo:** Gruppe `sudo` = `pikan`; dazu `/etc/sudoers.d/010_pi-nopasswd`: **`pikan ALL=(ALL) NOPASSWD: ALL`**
- `pikan` ist in der Gruppe `docker` (entspricht effektiv root) sowie in `adm`, `gpio`, `i2c`, `spi`, `ollama` u. a.
- **fail2ban / CrowdSec:** nicht installiert
- **Letzte Logins:** SSH von `192.168.178.20` (2026-10-26); lokale Logins auf tty1
- Portainer (9443) bietet über `docker.sock` Root-Zugriff und ist für das ganze LAN offen

## 10. Backups

| Was | Wohin | Wann zuletzt | Automatisch? |
|---|---|---|---|
| Vaultwarden (Daten + Compose) | `~/backups/vaultwarden-data-2026-12-20-0035.tar.gz` (+ ältere vom 2026-10-26), auf der SD-Karte; laut Nutzer zusätzlich eine Kopie auf dem PC | 2026-12-20 | nein |
| Portainer-Daten (Volume) | `~/backups/portainer-data-2026-12-20-0035.tar.gz` (vor dem Update auf 2.45.6) | 2026-12-20 | nein |
| cloudflared-Compose (alter Stand) | `~/backups/cloudflared-docker-compose-2026-12-20-0035.yaml` | 2026-12-20 | nein |
| Telegram-Bot-Code | `~/Telegram-InfoBot-BU/` (Kopie des Ordners) | 2025-04-14 | nein |
| Home-Assistant-Konfiguration (alt) | `~/Homeassistant_BU/` | 2025-04-21 | nein |
| dpkg-Status | `/var/backups` (Debian-Standard-Timer) | täglich | ja (bringt für die Wiederherstellung kaum etwas) |
| Ganzes System (rpi-clone) | – | **unbekannt**, kein Hinweis auf Nutzung | nein |

**Fazit: Es gibt keine automatische Sicherung.** Außerhalb des Pi liegt nur die manuelle Vaultwarden-Kopie auf dem PC vom 2026-12-20. Fällt die SD-Karte aus, sind Portainer-Konfiguration, Bot-Daten und alle Projekte verloren, und Vaultwarden ist nur auf dem Stand vom 2026-12-20 wiederherstellbar.

## 11. Entwicklungsumgebung

| Tool | Version / Ort |
|---|---|
| **Claude Code** | **2.1.353**, nur als VS-Code-Extension über Remote-SSH: `~/.vscode-server/extensions/anthropic.claude-code-2.1.353-linux-arm64/resources/native-binary/claude`. Daneben liegt noch 2.1.310. Kein `claude` im PATH. Konfiguration in `~/.claude/` und `~/.claude.json` |
| VS Code Server | `~/.vscode-server` (6 Server-Versionen gespeichert); Extensions: Python, Pylance, Docker/Containers, GitLens, Dart/Flutter, Copilot (`~/.copilot`) |
| **Node.js / npm** | **nicht installiert** |
| Python | 3.11.2 (System), pip 23.0.1; venv `~/testumgebung1` |
| Git | 2.39.5 (`~/.gitconfig` vorhanden) |
| Docker | 29.10.2 + Compose 5.8.1 + buildx 0.39.1 |
| Ollama | 0.1.43 (siehe 8) |
| Sonstiges | jq 1.6, curl, wget, htop; `.dotnet` und `.codegpt` als Überbleibsel. Nicht vorhanden: gh, sqlite3, tmux, rclone, restic, borg, uv, bun |

**Projektordner in `~`:**

| Ordner | Inhalt |
|---|---|
| `Telegram-Infobot/` | Python-Telegram-Bot (python-telegram-bot ≥ 20): Wetter, Aktien, News (RSS), Katzenbilder, QR-Codes, Systemstatus (psutil), Admin-/Benutzerfreigabe. Läuft als Container. Kein Git |
| `Telegram-InfoBot-BU/` | Kopie davon (April 2025) |
| `Vaultwarden/`, `Claudflare-Tunnel/`, `portainer/` | Compose-Projekte (siehe 5) |
| `FPV-Crash-Counter/` | Flask-Web-App mit DB (Docker, Aug 2025), nicht aktiv |
| `glance/` | Dashboard-Konfiguration (glance.yml, home.yml), nicht aktiv |
| `KI-Projekte/` | `Chatbot/chatbot.py` (7 Zeilen, Ollama-Chat), `Affen_Intelligence/` (lädt Bilder über die Unsplash-API, API-Key in `config.py` [secret vorhanden]), `Docker-Projekte/` (leer) |
| `OllamaProjects/` | `Tiny/tiny1.py` (Ollama-Test), `Reflektionsapp/` (leer) |
| `Website/` | Flask-Testseite mit OpenWeatherMap-API (`config.py` [secret vorhanden]); Git-Repo; README: „Test Pilot Pi5“ |
| `Homeassistant/`, `Homeassistant_BU/` | Reste der früheren HA-Installation |
| `duckdns/` | DuckDNS-Updater (siehe 8) |
| `rpi-clone/` | Git-Klon des SD-Klon-Tools |
| `testumgebung1/` | Python-venv |

## 12. Logs (letzte 7–30 Tage, häufigste zuerst)

**systemd-Journal** (persistent, 1,0 GB):
1. **packagekit:** 463 Meldungen in 7 Tagen (1343 in 30 Tagen) `pk_package_set_update_severity: assertion …`. Harmloses Rauschen von PackageKit (Desktop-Update-Notifier)
2. **wpa_supplicant:** 4 Meldungen in 7 Tagen (11 in 30 Tagen) `bgscan simple: Failed to enable signal strength monitoring`. Harmlos
3. **NetworkManager:** 2 Warnungen in 30 Tagen
4. **Kernel seit Boot:** WLAN-Treiber `brcmf`: **„Firmware has halted or crashed“** (1×), dazu „bus is down“ (4×) und `wsec_key error` (3×). Das WLAN-Firmware ist also einmal abgestürzt
- Keine OOM-Kills, keine Unterspannung, keine fehlgeschlagenen Units
- Frühere Boots (April und Juni 2026) endeten mit „crash“ (unsauberes Ausschalten)

**Docker-Logs (7 Tage):**
- **cloudflared:** QUIC-Verbindungsabbrüche (`Application error 0x0 (remote)`: 21×, `timeout: no recent network activity`: 10×), Tunnel verbindet sich jeweils neu; 7× „version outdated“
- **vaultwarden:** 4× „Unable to download icon … dns error“. Unkritisch (Icon-Abruf aus dem Container)
- **portainer:** keine Fehler
- **mein-telegram-bot:** **in den letzten 30 Tagen keinerlei Logausgabe** (letzter Eintrag 2025-05-15). Der Container läuft und hat Netzverkehr, ob der Bot funktioniert, ist **unbekannt** → in Telegram einen Befehl wie `/status` testen

## 13. Ressourcen-Reserven

Ausgangslage: Last ~0,5, CPU bei geringer Auslastung, **~5,4 GB RAM verfügbar** (der Desktop-Stack, VS Code Server und Claude Code belegen zeitweise 1–1,5 GB davon), 416 GB Platz frei, Temperatur unkritisch, Lüfter vorhanden.

| Vorhaben | Einschätzung |
|---|---|
| **a) Monitoring (Beszel oder Uptime Kuma)** | **Problemlos.** Beszel Hub + Agent brauchen ~30–60 MB RAM, Uptime Kuma ~100–150 MB. Achtung: Container-RAM-Werte erscheinen erst, wenn `cgroup_enable=memory` gesetzt ist. SD-Schreiblast bei Uptime Kuma (SQLite-Heartbeats) moderat; Intervalle nicht zu kurz wählen |
| **b) Node.js-Dienst + SQLite (KI-Assistent mit Claude-API)** | **Problemlos.** Die Inferenz läuft in der Cloud; lokal fallen nur ~100–250 MB RAM und wenig CPU an. Node.js ist noch nicht installiert (in Docker unnötig). SQLite mit WAL ist auf der SD vertretbar, besser auf einer SSD. Über den vorhandenen Tunnel einfach erreichbar, dann aber mit Cloudflare Access absichern |
| **c) Whisper / Piper (Sprache)** | **Piper: gut machbar** (TTS auf dem Pi 5 schneller als Echtzeit, ~100–200 MB RAM). **Whisper: eingeschränkt.** whisper.cpp oder faster-whisper mit `tiny`/`base` (int8) ist für kurze Sprachbefehle brauchbar (einige Sekunden Latenz). `small` ist deutlich langsamer, `medium`/`large` sind auf der CPU nicht praxistauglich. Während der Transkription laufen alle 4 Kerne unter Volllast, der Lüfter ist dann nötig. Alternativ STT per Cloud-API oder auf einem stärkeren Rechner. Gemessen wurde das nicht, es handelt sich um eine Einschätzung |

Zusammen sind a + b + c(Piper + Whisper base) mit 8 GB RAM realistisch. Speicherplatz ist reichlich vorhanden (432 GB frei). RAM ließe sich durch Abschalten des Desktops gewinnen (`multi-user.target`, spart einige hundert MB RAM). Lokale LLMs über Ollama sind auf dem Pi 5 für „Jarvis“ nur mit sehr kleinen Modellen nutzbar und langsam.

## 14. Risiken und Empfehlungen

**Hoch**
1. **Keine automatischen Backups, extern nur eine manuelle Vaultwarden-Kopie auf dem PC.** Gerade für Vaultwarden kritisch. → Tägliches automatisches Backup (SQLite-`.backup` oder `vaultwarden backup` + `rsa_key.pem` + `attachments`) auf NAS/PC/Cloud, z. B. mit restic/rclone, und den Restore testen.
2. **System läuft von der SD-Karte** (~0,85 GB/Tag Schreiblast, 1 GB persistentes Journal, Docker auf SD, mehrere unsaubere Abschaltungen). → Auf eine NVMe-SSD (M.2 HAT) umziehen. Bis dahin Journal begrenzen (`SystemMaxUse=`), Docker-Log-Rotation in `daemon.json` setzen und eine USV bzw. sauberes Herunterfahren einplanen.
3. **Vaultwarden-Admin-Panel öffentlich erreichbar** (`pi.hakan-bulut.de/admin`), kein Cloudflare Access davor. → Mit einer Access-Policy auf `/admin` absichern oder das Panel deaktivieren (`ADMIN_TOKEN` entfernen), solange es nicht gebraucht wird. `ha.hakan-bulut.de` ebenfalls prüfen.
4. **Keine automatischen Updates.** Der Rückstand (139 Pakete, 67 Security) wurde am 2026-12-20 eingespielt, ohne Automatisierung entsteht er aber wieder. → `unattended-upgrades` für die Security-Quelle einrichten. Bookworm ist jetzt `oldstable`; mittelfristig ein Upgrade auf Debian 13 (trixie) bzw. das aktuelle Raspberry Pi OS planen und den Support-Zeitraum auf debian.org/releases prüfen.

**Mittel**
5. **Keine Host-Firewall**, dazu eine globale IPv6-Adresse. → Freigaben in der FRITZ!Box prüfen (IPv4 und IPv6); nftables/ufw mit Default-Deny einrichten (SSH und 9443 nur aus 192.168.178.0/24). Beachten: Von Docker veröffentlichte Ports umgehen ufw, dafür die `DOCKER-USER`-Kette nutzen.
6. **SSH erlaubt Passwort-Login**, `NOPASSWD: ALL` für pikan, X11Forwarding an, kein fail2ban. → `PasswordAuthentication no` (Key ist vorhanden), X11Forwarding aus, `PermitRootLogin no`; sudo mit Passwort erwägen.
7. **Portainer** (seit 2026-12-20 auf 2.45.6, aber weiter mit `latest`-Tag) ist mit docker.sock im ganzen LAN offen. → Auf eine feste Version pinnen; Zugriff einschränken oder durch das künftige Monitoring ersetzen.
8. **Ollama sehr alt** (0.1.43, ohne Modelle). → Entfernen oder deaktivieren, falls nicht mehr gebraucht. (cloudflared wurde am 2026-12-20 auf 2026.12.2 aktualisiert.)
9. **`latest`-Tags** bei Vaultwarden und Portainer → feste Versionen pinnen und gezielt updaten (z. B. mit Diun oder Watchtower im Notify-Modus).
10. **`cgroup_disable=memory`** → Es gibt kein RAM-Monitoring und keine Limits pro Container. Für Jarvis `cgroup_enable=memory` setzen.
11. **Nur WLAN** (einmaliger Firmware-Crash, QUIC-Abbrüche des Tunnels). → Für einen Server LAN-Kabel verwenden und eine feste DHCP-Reservierung einrichten.

**Niedrig / Aufräumen**
12. Docker ist aufgeräumt (2026-12-20). Offen: Volume `Bitwarden` (alte Tresor-DB) nach Prüfung löschen; Volume `fpv-crash-counter_db-data` behalten oder sichern. Alte Kernel 6.12.20/6.12.109 per `apt autoremove` entfernbar.
13. DuckDNS-Cron läuft alle 5 Minuten und schlägt fehl (502) → entfernen, falls er nicht mehr gebraucht wird.
14. `~/Telegram-Infobot/.env` hat Modus 644 → `chmod 600`. Vaultwarden-Datendateien gehören root mit 644 (durch das 700-Home abgeschwächt).
15. Desktop, CUPS, Bluetooth, ModemManager, VLC und Chromium sind für einen Headless-Server unnötig → `multi-user.target`, nicht benötigte Dienste deaktivieren.
16. Zeitzone Europe/London und Locale en_GB → für DE ggf. Europe/Berlin setzen (wichtig für Cron-Zeiten und Logs von Jarvis).
17. Nicht aktive Compose-Projekte (FPV-Crash-Counter mit `FLASK_ENV=development`, glance mit `privileged`) vor einer Reaktivierung prüfen.
18. Telegram-Bot loggt nichts → Funktion testen; Logging/Healthcheck ergänzen.
19. Vaultwarden ohne SMTP → keine Mail-Benachrichtigungen bei neuen Logins.

---

## Nicht ermittelbar / offene Punkte

| Punkt | Wie herausfinden |
|---|---|
| Gesundheit/Verschleiß der SD-Karte | SD-Karten liefern kein SMART. Nur indirekt prüfbar (Herstellertool, `badblocks` read-only, Fehler im dmesg), sicherer ist der Umzug auf eine SSD |
| Cloudflare Access (endgültig) | Zero Trust Dashboard → Access → Applications. Lokal war nur erkennbar, dass `/admin` ohne Access-Redirect antwortet |
| Portweiterleitungen / IPv6-Freigaben der FRITZ!Box | FRITZ!Box-Oberfläche → Internet → Freigaben |
| DHCP-Reservierung für 192.168.178.73 | FRITZ!Box → Heimnetz → Netzwerk |
| Externe Backups (PC/NAS/Cloud) | beim Nutzer nachfragen; auf dem Pi gibt es keine Spuren davon |
| Ob rpi-clone je benutzt wurde | kein Log vorhanden; beim Nutzer nachfragen |
| Funktion des Telegram-Bots | Befehl im Telegram-Chat senden |
| RAM-Verbrauch pro Container | erst nach `cgroup_enable=memory` + Neustart messbar (ersatzweise `ps` auf dem Host) |
| Ob Vaultwarden 1.37.5 die neueste Version ist | `latest` wurde am 2026-12-20 neu gezogen und lieferte 1.37.5, das ist also der aktuelle Stand des Tags |
| Ob das Volume `Bitwarden` noch Daten enthält, die im aktuellen Tresor fehlen | Inhalt ist bekannt (alte `db.sqlite3` vom 2025-04-19); nur der Nutzer kann beurteilen, ob noch etwas daraus gebraucht wird |

---

## Änderungen am 2026-12-20

Durchgeführt vom Nutzer bzw. auf ausdrücklichen Wunsch des Nutzers, nach der ersten Bestandsaufnahme:

1. **Ollama-Modelle gelöscht** (llava, llava-phi3, tinyllama; 7,8 GB). Der Ollama-Dienst ist noch installiert und läuft.
2. **Vaultwarden-Daten auf den PC kopiert** (durch den Nutzer).
3. **`apt full-upgrade`** (139 Pakete inkl. 67 Security, Docker 29.10.2, Compose 5.8.1) und **Neustart** → Kernel `6.12.119`.
4. **Lokale Sicherungen vor den Container-Updates** in `~/backups/`: Vaultwarden-Daten, Portainer-Volume, alte cloudflared-Compose-Datei.
5. **Container aktualisiert**, jeweils mit `docker compose pull` + `up -d`:
   - Vaultwarden 1.37.4 → **1.37.5** (healthy, über den Tunnel erreichbar)
   - cloudflared 2026.10.3 → **2026.12.2** (Tag in `~/Claudflare-Tunnel/docker-compose.yaml` angepasst; 4 Tunnel-Verbindungen aktiv)
   - Portainer 2.27.4 → **2.45.6** (Datenbank automatisch migriert; `https://localhost:9443` antwortet mit 200)
   - Telegram-Bot: **nicht** aktualisiert. Er wird lokal aus `~/Telegram-Infobot` gebaut, die Abhängigkeiten sind nicht gepinnt (`python-telegram-bot>=20`), ein Neubau könnte den Bot also brechen.
6. **Docker aufgeräumt** (nachdem der Nutzer bestätigt hatte, dass Vaultwarden und der Tunnel laufen): 59 ungenutzte Images (~6 GB) und 1,1 GB Build-Cache entfernt, außerdem 6 anonyme Volumes (Reste eines alten Mosquitto-Containers: leer bzw. Logs/`mosquitto.db`) und die Netze `hassio` und `homeassitant_default`. **Behalten** wurden die Volumes `Bitwarden` (alte Tresor-DB) und `fpv-crash-counter_db-data`. Der Tag `cloudflared:2026.12.2` wurde danach wiederhergestellt. Belegung von `/`: 23 GB → 15 GB.
7. **Nicht** geändert: `latest`-Tags bei Vaultwarden und Portainer, `cgroup_disable=memory`, SSH, Firewall, unattended-upgrades.

Nach dem Neustart gab es nur übliche Boot-Meldungen im Journal: `brcm-pcie link down` (kein PCIe-Gerät angeschlossen), Bluetooth-Plugin-Fehler, `wpa_supplicant bgscan`. Keine Hinweise auf Probleme.
