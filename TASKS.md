# Tasks: Homelab (privat)

> **Privat.** Index der offenen Pflege- und Sicherheitsaufgaben für HA, Pi und Netz. IDs stammen aus dem Vision-Projekt (`KI-Server/TASKS.md`).
> Format: `- [ ] **T-ID** Aufgabe · Bezug`. Details bei Bedarf in `tasks/T-ID-kurzname.md`; Erledigtes ins Monatsarchiv [tasks/erledigt/](tasks/erledigt/).
> Fr = Frage in [bestandsaufnahme-fragen.md](bestandsaufnahme-fragen.md).

## Offen
> Reihenfolge = Priorität. Prio 1 ist Teil von Phase 0 der Vision-Roadmap; Backups folgen mit der Hardware.

### Prio 1 · Angriffsfläche schließen (sofort)
- [ ] **T-027** FRITZ!Box: Portfreigaben und IPv6-Freigaben für Pi und HA prüfen (zeigt, was von außen erreichbar ist)
- [ ] **T-026** Cloudflare Zero Trust: prüfen, ob Access-Policies existieren (HA, Vaultwarden) · Fr8
- [ ] **T-061** HA von außen absichern (Access scheidet wegen Companion App aus): `ip_ban_enabled` + `login_attempts_threshold`, Cloudflare-WAF-Länderregel; langfristig Tailscale prüfen (→ Vision-Konzept, offene Frage 1)
- [ ] **T-076** Vaultwarden: 2FA (TOTP) für das eigene Konto prüfen/einrichten
- [ ] **T-074** `~/Telegram-Infobot/.env` auf chmod 600; Bot-Funktion testen

### Prio 2 · SD-Karte schonen
- [ ] **T-066** Journal und Docker-Logs begrenzen (SD-Schonung)
- [ ] **T-067** Umstieg SD → NVMe-SSD (M.2 HAT)

### Prio 3 · Härten
- [ ] **T-078** Vaultwarden `/admin` von außen abschalten (nur aus dem LAN oder `ADMIN_TOKEN` entfernen); heute nur per Token geschützt
- [ ] **T-100** Zentraler Zugang: SSH-Keys PC → Pi und HA, Schlüssel mit Passphrase (bestehendes `id_rsa` am PC prüfen; Anlass Vision T-113) (vor T-063, sonst sperrt man sich aus)
- [ ] **T-063** SSH härten: Passwort-Login aus, X11Forwarding aus, PermitRootLogin no
- [ ] **T-064** Host-Firewall (nftables/ufw, DOCKER-USER), SSH und 9443 nur aus dem LAN
- [ ] **T-075** Portainer nur aus dem LAN bzw. später durch Monitoring ersetzen
- [ ] **T-065** unattended-upgrades für Security-Updates
- [ ] **T-071** Versionen pinnen (Vaultwarden, Portainer statt `latest`)

### Prio 4 · Grundlagen für den Wächter
- [ ] **T-024** Netzwerk: feste IPs/Reservierungen in der FritzBox prüfen · K4
- [ ] **T-068** LAN-Kabel statt WLAN, DHCP-Reservierung
- [ ] **T-070** `cgroup_enable=memory` setzen (Voraussetzung für Container-Monitoring) (vor dem Wächter, Vision T-120)
- [ ] **T-069** Zeitzone auf Europe/Berlin

### Prio 5 · HA-Pflege (Backup von Hand vor jeder Änderung, Vision T-106)
- [ ] **T-041** HA Core auf 2026.12.2 aktualisieren (nach den Update-Regeln, Vision T-106; vorher Backup über die HA-Option beim Update)
- [ ] **T-042** Legacy Shell Commands (Telegram-Bot v1/v2, spotify_play) prüfen und entfernen
- [ ] **T-050** Add-on „Jarvis Web-UI“ (gestoppt): klären, ob noch gebraucht
- [ ] **T-043** 5 deaktivierte Automationen prüfen und löschen
- [ ] **T-045** Google Translate TTS entfernen, Piper behalten
- [ ] **T-046** Recorder konfigurieren (purge_keep_days, exclude)
- [ ] **T-044** 42 Geräte ohne Raum zuweisen
- [ ] **T-048** FP2 Flur neu konfigurieren
- [ ] **T-047** Aqara P1 Flur: Batterie tauschen
- [ ] **T-049** iPad Companion App prüfen (unavailable)

### Prio 6 · Aufräumen
- [ ] **T-072** Aufräumen: Ollama, DuckDNS-Cron, alte Kernel, ggf. Desktop · Fr15, Fr16
### Später · Backups (mit der Hardware, Vision T-088 und T-108)
- [ ] **T-062** Vaultwarden-Backup: vorerst manuell auf ein anderes Gerät (PC oder Dell), Restore testen; außer Haus später mit der Hardware
- [ ] **T-040** HA-Backup: vorerst manuell auf ein anderes Gerät (PC oder Pi), Restore testen; außer Haus später mit der Hardware
- [ ] **T-073** Volume `Bitwarden` (alte Tresor-DB) prüfen, dann löschen · Fr17 (nach T-062)
### Bewusst nicht umgesetzt (Risiko getragen)
- [ ] **T-079** [Jarvis v3: Sofortmaßnahmen gegen Prompt-Injection](tasks/T-079-v3-prompt-injection-sofortmassnahmen.md): 2026-12-20 entschieden, keine Sofortmaßnahmen; Risiko bis zur Ablösung durch Vision getragen. Befunde dienen als Eingabe für den Vision Core.

## Erledigt
Siehe Archiv: [tasks/erledigt/](tasks/erledigt/) (monatlich).
