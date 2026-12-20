# Jarvis v3 Addon Installation

## Schritt 1: Dateien kopieren
Oeffne das **SSH Terminal** (Advanced SSH & Web Terminal) und fuehre aus:

```bash
mkdir -p /addons/jarvis-v3
cp /config/jarvis-v3/addon/Dockerfile /addons/jarvis-v3/
cp /config/jarvis-v3/addon/build.yaml /addons/jarvis-v3/
cp /config/jarvis-v3/addon/config.yaml /addons/jarvis-v3/
cp /config/jarvis-v3/addon/run.sh /addons/jarvis-v3/
```

## Schritt 2: Addon laden
```bash
ha addons reload
ha addons install local_jarvis-v3
```

## Schritt 3: Konfigurieren
In HA unter Einstellungen > Add-ons > Jarvis v3 > Konfiguration:
- `telegram_token`: Dein Telegram Bot Token
- `web_auth_token`: Passwort fuer das Web-Dashboard

## Schritt 4: Starten
```bash
ha addons start local_jarvis-v3
```

## Claude-Credentials
Die Credentials muessen einmalig kopiert werden (bereits erledigt):
```bash
# Falls noetig, nochmal ausfuehren:
cp -r /data/home/.claude/ /config/jarvis-v3/.claude/
```
