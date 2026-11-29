#!/bin/bash
# Writes /etc/prostim/env for the prostim service: every SSM parameter under /prostim/env/ (NAME = value,
# secrets as SecureString) plus GIT_COMMIT, the commit /healthz reports. Runs as root before each start.
set -euo pipefail
umask 077
# systemd gives this root step the service user's HOME (the data disk): keep the AWS CLI's files out of it.
export HOME=/root
mkdir -p /etc/prostim
target=/etc/prostim/env
next=$(mktemp /etc/prostim/env.XXXXXX)
trap 'rm -f "$next"' EXIT
if ! aws ssm get-parameters-by-path --region eu-north-1 --path /prostim/env/ --with-decryption --output json \
  | node -e 'let text = ""; process.stdin.on("data", chunk => text += chunk).on("end", () => {
      for (const { Name, Value } of JSON.parse(text).Parameters) process.stdout.write(`${Name.split("/").pop()}=${JSON.stringify(Value)}\n`);
    });' > "$next"; then
  # SSM unreachable: start with the last settings rather than not at all.
  if [ -s "$target" ]; then echo "env.sh: SSM unavailable, keeping the previous $target" >&2; exit 0; fi
  echo "env.sh: SSM unavailable and no previous settings" >&2; exit 1
fi
echo "GIT_COMMIT=$(git -c safe.directory=/opt/prostim -C /opt/prostim rev-parse HEAD)" >> "$next"
chmod 600 "$next"
mv "$next" "$target"
