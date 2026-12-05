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
for unit in prostim.service prostim-update.service prostim-update.timer; do
  install -m 644 "/opt/prostim/deploy/aws/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --quiet prostim prostim-update.timer
systemctl start prostim-update.timer
systemctl restart prostim
for attempt in $(seq 1 40); do
  commit=$(curl -fsS http://127.0.0.1:8080/healthz 2>/dev/null | node -e 'let t = ""; process.stdin.on("data", c => t += c).on("end", () => { try { process.stdout.write(JSON.parse(t).commit || ""); } catch {} })' || true)
  if [ "$commit" = "${sha:0:7}" ]; then echo "про.стим ${sha:0:7} is up"; exit 0; fi
  sleep 1
done
echo "про.стим did not come up with ${sha:0:7}" >&2
journalctl -u prostim -n 60 --no-pager >&2
exit 1
