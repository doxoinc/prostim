#!/bin/bash
# Installs the commit already checked out in /opt/prostim and restarts про.стим, then waits until /healthz
# reports it. Run as root by update.sh after `git checkout <sha>`; also installs the systemd units.
set -euo pipefail
sha=${1:?usage: deploy.sh <commit>}
cd /opt/prostim/site
install -d -o prostim -g prostim /var/cache/prostim-npm
runuser -u prostim -- env HOME=/var/cache/prostim-npm npm_config_cache=/var/cache/prostim-npm \
  npm ci --omit=dev --no-audit --no-fund --update-notifier=false --loglevel=error
# ffmpeg for compressing videos on the server; installed once, and the deploy goes on without it if that fails.
bash /opt/prostim/deploy/aws/ffmpeg.sh || echo "ffmpeg was not installed — videos above their quality will be refused" >&2
for unit in prostim.service prostim.socket prostim-update.service prostim-update.timer; do
  install -m 644 "/opt/prostim/deploy/aws/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --quiet prostim prostim-update.timer
systemctl start prostim-update.timer
# The port belongs to systemd (prostim.socket), so nobody gets an error while the server restarts. The first time
# the server still holds the port itself and has to let go of it; without the socket it listens on its own as before.
if ! systemctl is-active --quiet prostim.socket; then
  systemctl stop prostim
  systemctl start prostim.socket || echo "prostim.socket did not start — the server opens the port itself" >&2
fi
systemctl enable --quiet prostim.socket || true
systemctl restart prostim
for attempt in $(seq 1 40); do
  commit=$(curl -fsS --max-time 5 http://127.0.0.1:8080/healthz 2>/dev/null | node -e 'let t = ""; process.stdin.on("data", c => t += c).on("end", () => { try { process.stdout.write(JSON.parse(t).commit || ""); } catch {} })' || true)
  if [ "$commit" = "${sha:0:7}" ]; then echo "про.стим ${sha:0:7} is up"; exit 0; fi
  sleep 1
done
echo "про.стим did not come up with ${sha:0:7}" >&2
journalctl -u prostim -u prostim.socket -n 60 --no-pager >&2
# The version put back after this one (update.sh) may be older than the socket and open the port itself.
systemctl disable --now --quiet prostim.socket || true
exit 1
