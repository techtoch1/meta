#!/usr/bin/env bash
# One-time server setup. Run as root on the SSH server:  sudo bash setup.sh "ssh-ed25519 AAAA... github-deploy"
# Needs Node 18+ (22 recommended), rsync and curl already installed.
set -euo pipefail
PUBKEY="${1:?pass the deploy public key as the first argument}"
APP=/opt/aligned-checklist

id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
install -d -o deploy -g deploy "$APP"
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
grep -qxF "$PUBKEY" /home/deploy/.ssh/authorized_keys 2>/dev/null || echo "$PUBKEY" >> /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys; chmod 600 /home/deploy/.ssh/authorized_keys

[ -f /etc/aligned-checklist.env ] || install -m 600 -o root -g root /dev/null /etc/aligned-checklist.env
cat > /etc/sudoers.d/aligned-checklist <<'S'
deploy ALL=(root) NOPASSWD: /bin/systemctl restart aligned-checklist
S
chmod 440 /etc/sudoers.d/aligned-checklist

cp "$(dirname "$0")/aligned-checklist.service" /etc/systemd/system/
systemctl daemon-reload && systemctl enable aligned-checklist
echo "Now edit /etc/aligned-checklist.env (META_APP_ID, META_APP_SECRET, BASE_URL, PORT=3000), then push to main."
