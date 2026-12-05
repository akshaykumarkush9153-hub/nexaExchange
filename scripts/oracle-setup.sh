#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  exec sudo -- "$0" "$@"
fi

DOMAIN="${1:-}"
REPO_URL="${NEXA_REPO_URL:-https://github.com/akshaykumarkush9153-hub/nexaExchange.git}"
APP_DIR="${NEXA_APP_DIR:-/opt/nexaexchange}"

if [[ ! "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]]; then
  echo "Usage: sudo bash scripts/oracle-setup.sh your-subdomain.duckdns.org" >&2
  exit 1
fi

if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update
  apt-get install -y ca-certificates curl git openssl docker.io docker-compose-v2
  systemctl enable --now docker
else
  echo "This setup script supports Ubuntu/Debian servers with apt-get." >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose v2 is unavailable. Install the docker-compose-v2 package." >&2
  exit 1
fi

if [[ ! -f /swapfile ]] && (( $(awk '/MemTotal/ {print $2}' /proc/meminfo) < 3000000 )); then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if [[ -d "$APP_DIR/.git" ]]; then
  git -C "$APP_DIR" pull --ff-only origin main
else
  mkdir -p "$(dirname "$APP_DIR")"
  git clone "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR"
ENV_FILE="$APP_DIR/.env.production"
if [[ ! -f "$ENV_FILE" ]]; then
  umask 077
  {
    printf 'DOMAIN=%s\n' "$DOMAIN"
    printf 'AUTH_SECRET=%s\n' "$(openssl rand -hex 48)"
  } > "$ENV_FILE"
elif ! grep -q "^DOMAIN=$DOMAIN$" "$ENV_FILE"; then
  echo "$ENV_FILE already exists with a different domain; update it manually." >&2
  exit 1
fi
chmod 600 "$ENV_FILE"

if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
fi

chmod +x "$APP_DIR/scripts/server-backup.sh"
mkdir -p "$APP_DIR/data/backups"

cat > /etc/systemd/system/nexaexchange-backup.service <<EOF
[Unit]
Description=NexaExchange SQLite backup
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
WorkingDirectory=$APP_DIR
ExecStart=$APP_DIR/scripts/server-backup.sh
EOF

cat > /etc/systemd/system/nexaexchange-backup.timer <<'EOF'
[Unit]
Description=Daily NexaExchange backup

[Timer]
OnCalendar=*-*-* 02:00:00
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now nexaexchange-backup.timer

docker compose up -d --build
docker compose ps

echo
echo "NexaExchange is starting at https://$DOMAIN"
echo "Make sure DNS points to this server and ports 80/443 are open in Oracle."
echo "Database backups: $APP_DIR/data/backups (kept for 30 days)"
