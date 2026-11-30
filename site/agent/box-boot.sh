#!/bin/bash
# dotop cloud computer: what runs inside a person's cloud Linux (an AWS Fargate task on a stock Node.js image).
# Brings back the files of the last session, installs the AI engines, writes the agent's settings from the
# environment and starts the agent — from then on it is an ordinary computer in ИИ-мир. Files are saved back
# every five minutes when something changed and once more when the computer is stopped (AWS sends SIGTERM
# and gives two minutes). Environment: DOTOP_SERVER, DOTOP_TOKEN (the device's own token), DOTOP_BOX;
# DOTOP_WORK (default /work) and DOTOP_SKIP_INSTALL for running it outside the cloud.
set -u
WORK="${DOTOP_WORK:-/work}"
export HOME="$WORK"
# The computer is a person's own microVM and everything runs as root there. Claude Code refuses «full
# access» (--dangerously-skip-permissions) as root unless it is told this is a deliberate sandbox.
export IS_SANDBOX=1
mkdir -p "$WORK"
cd "$WORK" || exit 1
api() { curl -fsS --retry 3 -H "Authorization: Bearer $DOTOP_TOKEN" "$@"; }

# 1. The files of the last session
if api -o /tmp/dotop-work.tgz "$DOTOP_SERVER/api/agent/box/snapshot" && [ -s /tmp/dotop-work.tgz ]; then
  tar -xzf /tmp/dotop-work.tgz -C "$WORK" && echo "dotop: файлы восстановлены"
fi
rm -f /tmp/dotop-work.tgz

# A sign-in left in an old snapshot (saved before they were kept out) is not brought back either.
rm -f "$WORK/.claude/.credentials.json" "$WORK/.codex/auth.json"

# 2. AI engines: Claude Code and Codex work through the cloud of dotop with no account, or on the person's
# own account after a sign-in from the site
if [ -z "${DOTOP_SKIP_INSTALL:-}" ]; then
  npm install -g --silent @anthropic-ai/claude-code @openai/codex >/tmp/dotop-npm.log 2>&1 || echo "dotop: движки ИИ не установились, см. /tmp/dotop-npm.log"
fi

# 3. Tools on demand: «dotop-tools blender», «dotop-tools godot»
if [ -z "${DOTOP_SKIP_INSTALL:-}" ] && [ -w /usr/local/bin ]; then
  cat > /usr/local/bin/dotop-tools <<'TOOLS'
#!/bin/bash
# Installs a heavy tool into ~/tools, kept between sessions. Blender runs headless: blender -b file.blend ...
set -e
mkdir -p "$HOME/tools" && cd "$HOME/tools"
case "${1:-}" in
  blender)
    [ "$(uname -m)" = "x86_64" ] || { echo "Blender для Linux собирается под x86_64 — запусти компьютер «Мощный» или «Студия»"; exit 1; }
    url=$(curl -fsSL https://download.blender.org/release/ | grep -o 'Blender[0-9.]*/' | sort -V | tail -1)
    file=$(curl -fsSL "https://download.blender.org/release/$url" | grep -o 'blender-[0-9.]*-linux-x64\.tar\.xz' | sort -V | tail -1)
    curl -fL "https://download.blender.org/release/$url$file" | tar -xJ && ln -sf "$HOME/tools/${file%.tar.xz}/blender" "$HOME/tools/blender"
    echo "Blender: ~/tools/blender -b сцена.blend -o //кадр -f 1" ;;
  godot)
    arch=$([ "$(uname -m)" = "x86_64" ] && echo x86_64 || echo arm64)
    curl -fL -o godot.zip "https://github.com/godotengine/godot/releases/download/4.3-stable/Godot_v4.3-stable_linux.$arch.zip" && unzip -oq godot.zip && rm godot.zip && ln -sf "$HOME/tools/Godot_v4.3-stable_linux.$arch" "$HOME/tools/godot"
    echo "Godot: ~/tools/godot --headless --path проект --export-release Web build/index.html" ;;
  *) echo "dotop-tools blender | godot" ;;
esac
TOOLS
  chmod +x /usr/local/bin/dotop-tools
fi
export PATH="$HOME/tools:$PATH"

# 4. The agent, set up from the environment: the same program as on a person's computer
curl -fsSL "$DOTOP_SERVER/agent.mjs" -o /tmp/dotop-agent.mjs || { echo "dotop: агент не скачался"; exit 1; }
mkdir -p "$WORK/projects"
[ -n "$(ls -A "$WORK/projects")" ] || mkdir -p "$WORK/projects/мой-проект"
mkdir -p "$WORK/.prostim"
DOTOP_CONFIG="$WORK/.prostim/agent.json" node -e '
  const fs = require("fs"), file = process.env.DOTOP_CONFIG;
  let config = {}; try { config = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  Object.assign(config, { server: process.env.DOTOP_SERVER, token: process.env.DOTOP_TOKEN, allow: "full", name: "Облачный ПК" });
  config.workspaces ||= [];
  fs.writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600 });
'
export PROSTIM_AGENT_CONFIG="$WORK/.prostim/agent.json"
dirs=()
for dir in "$WORK"/projects/*/; do dirs+=(--dir "${dir%/}"); done

# 5. Saving: the whole home without caches and installed packages (they come back with npm install), and
# without the sign-ins to a person's own Claude and ChatGPT accounts: dotop does not keep them, so after a
# restart the person signs in again («Облачный ПК» → «Свои аккаунты»).
save() {
  tar --exclude='./.npm' --exclude='./.cache' --exclude='node_modules' --exclude='./.prostim' \
    --exclude='./.claude/.credentials.json' --exclude='./.codex/auth.json' --exclude='./.codex/auth.json.lock' \
    -czf /tmp/dotop-out.tgz -C "$WORK" . 2>/dev/null \
    && api -T /tmp/dotop-out.tgz -H 'Content-Type: application/gzip' "$DOTOP_SERVER/api/agent/box/snapshot" >/dev/null \
    && touch /tmp/dotop-saved && echo "dotop: файлы сохранены"
}
touch /tmp/dotop-saved
( while sleep 300; do
    if [ -n "$(find "$WORK" -newer /tmp/dotop-saved -type f -not -path '*/.npm/*' -not -path '*/.cache/*' -not -path '*/node_modules/*' -print -quit 2>/dev/null)" ]; then save; fi
  done ) &
saver=$!

node /tmp/dotop-agent.mjs "${dirs[@]}" &
agent=$!
stopping() { kill "$agent" 2>/dev/null; kill "$saver" 2>/dev/null; wait "$agent" 2>/dev/null; save; exit 0; }
trap stopping TERM INT
wait "$agent"
kill "$saver" 2>/dev/null
save
