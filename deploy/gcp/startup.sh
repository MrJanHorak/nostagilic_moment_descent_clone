#!/bin/bash
# Kestrel Salvage game server: Compute Engine startup script (runs as root on every boot).
# Installs Node and Caddy once, then fetches the latest code from GitHub, installs
# the runtime dependency and (re)starts the server behind Caddy, which serves
# wss:// with an automatic Let's Encrypt certificate.
#
# Settings come from instance metadata (see deploy/gcp/README.md):
#   repo           git URL to deploy (default: the public GitHub repository)
#   branch         branch to deploy (default: main)
#   allow-origins  comma-separated sites allowed to connect (default: the Netlify site)
#   domain         host name for the certificate (default: <external-ip>.sslip.io)
set -euo pipefail

meta() { curl -sf -H 'Metadata-Flavor: Google' "http://metadata.google.internal/computeMetadata/v1/$1" || true; }
REPO=$(meta instance/attributes/repo); REPO=${REPO:-https://github.com/MrJanHorak/nostagilic_moment_descent_clone.git}
BRANCH=$(meta instance/attributes/branch); BRANCH=${BRANCH:-main}
ORIGINS=$(meta instance/attributes/allow-origins); ORIGINS=${ORIGINS:-https://kestrel-salvage.netlify.app}
# Pilot accounts (email sign-in): the web API key from Identity Platform / Firebase.
# The project defaults to this VM's own Google Cloud project.
AUTH_KEY=$(meta instance/attributes/firebase-web-api-key)
AUTH_PROJECT=$(meta instance/attributes/firebase-project-id); AUTH_PROJECT=${AUTH_PROJECT:-$(meta project/project-id)}
IP=$(meta instance/network-interfaces/0/access-configs/0/external-ip)
DOMAIN=$(meta instance/attributes/domain); DOMAIN=${DOMAIN:-${IP//./-}.sslip.io}
APP=/opt/descended

# A 1 GB e2-micro is happier with a little swap during npm installs.
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Node 24 (the version the project declares) and Caddy, installed once.
if ! command -v node >/dev/null || ! node -v | grep -q '^v24\.'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs git
fi
if ! command -v caddy >/dev/null; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update && apt-get install -y caddy
fi

# Latest code. Only `three` is needed at runtime (dev tools are skipped).
id descended >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin descended
if [ -d "$APP/.git" ]; then git -C "$APP" fetch --depth 1 origin "$BRANCH" && git -C "$APP" reset --hard "origin/$BRANCH"
else git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP"; fi
cd "$APP" && npm ci --omit=dev --no-audit --no-fund --engine-strict=false
chown -R descended:descended "$APP"

# Moderation needs an admin token. Generate one once (root-only file) unless the owner
# already set ADMIN_TOKEN by hand in a systemd drop-in. Read it with:
#   sudo cat /etc/descended/env
mkdir -p /etc/descended && chmod 700 /etc/descended
if ! grep -qs ADMIN_TOKEN /etc/descended/env /etc/systemd/system/descended.service.d/*.conf; then
  echo "ADMIN_TOKEN=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> /etc/descended/env
fi
touch /etc/descended/env && chmod 600 /etc/descended/env

# Daily backup of leaderboards, shared levels and accounts; the last 14 days are kept
# in /var/backups/descended. Restore steps are in deploy/gcp/README.md.
mkdir -p /var/backups/descended && chmod 700 /var/backups/descended
cat > /usr/local/bin/descended-backup <<'BACKUP'
#!/bin/bash
set -euo pipefail
[ -d /var/lib/descended ] || exit 0
out=/var/backups/descended/descended-$(date -u +%Y-%m-%d).tgz
tar czf "$out.tmp" -C /var/lib descended && mv "$out.tmp" "$out"
ls -1t /var/backups/descended/descended-*.tgz | tail -n +15 | xargs -r rm --
BACKUP
chmod 755 /usr/local/bin/descended-backup
cat > /etc/systemd/system/descended-backup.service <<UNIT
[Unit]
Description=Back up Kestrel Salvage server data

[Service]
Type=oneshot
ExecStart=/usr/local/bin/descended-backup
UNIT
cat > /etc/systemd/system/descended-backup.timer <<UNIT
[Unit]
Description=Daily Kestrel Salvage data backup

[Timer]
OnCalendar=*-*-* 04:17:00
Persistent=true

[Install]
WantedBy=timers.target
UNIT

# The game server listens only on localhost; Caddy is the public face.
cat > /etc/systemd/system/descended.service <<UNIT
[Unit]
Description=Kestrel Salvage game server
After=network-online.target
Wants=network-online.target

[Service]
User=descended
WorkingDirectory=$APP
Environment=NODE_ENV=production PORT=8787 HOST=127.0.0.1 ALLOW_ORIGINS=$ORIGINS DATA_DIR=/var/lib/descended
Environment=FIREBASE_PROJECT_ID=$AUTH_PROJECT FIREBASE_WEB_API_KEY=$AUTH_KEY
EnvironmentFile=-/etc/descended/env
ExecStart=/usr/bin/node server/index.mjs
Restart=always
RestartSec=2
NoNewPrivileges=true
ProtectSystem=strict
StateDirectory=descended
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
  reverse_proxy 127.0.0.1:8787
}
CADDY

systemctl daemon-reload
systemctl enable descended caddy
systemctl enable --now descended-backup.timer
systemctl restart descended caddy
echo "Kestrel Salvage game server: wss://$DOMAIN/play (health: https://$DOMAIN/health), origins: $ORIGINS"
