#!/bin/bash
# dotop cloud computer: what runs inside a person's cloud Linux (an AWS Fargate task on a stock Node.js image).
# Brings back the files of the last session, installs the AI engines, writes the agent's settings from the
# environment and starts the agent — from then on it is an ordinary computer in ИИ-мир. Files are saved back
# every five minutes when something changed and once more when the computer is stopped (AWS sends SIGTERM
# and gives two minutes). Environment: DOTOP_SERVER, DOTOP_TOKEN (the device's own token), DOTOP_BOX;
# DOTOP_WORK (default /work) and DOTOP_SKIP_INSTALL for running it outside the cloud.
#
# A computer with a card (DOTOP_GPU=1) is an EC2 machine from the NVIDIA image instead: it also gets Node.js,
# a desktop (Xfce) on a VNC server that listens on localhost only, and VirtualGL, so Blender, Godot and Unity
# draw on the card. The site shows that desktop in the browser through the agent (DOTOP_SCREEN_PORT).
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

# 2a. A computer with a card: Node.js when the image has none, the desktop and VirtualGL
if [ -n "${DOTOP_GPU:-}" ] && [ -z "${DOTOP_SKIP_INSTALL:-}" ]; then
  export DEBIAN_FRONTEND=noninteractive
  if ! command -v node >/dev/null 2>&1; then
    { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y -qq nodejs; } >/tmp/dotop-node.log 2>&1 || echo "dotop: Node.js не установился, см. /tmp/dotop-node.log"
  fi
  if ! command -v Xvnc >/dev/null 2>&1; then
    { apt-get update -qq && apt-get install -y -qq --no-install-recommends xfce4 xfce4-terminal xfce4-taskmanager dbus-x11 tigervnc-standalone-server xfonts-base x11-xserver-utils mesa-utils fonts-dejavu-core firefox; } >/tmp/dotop-desktop.log 2>&1 || echo "dotop: рабочий стол не установился, см. /tmp/dotop-desktop.log"
  fi
  if ! command -v vglrun >/dev/null 2>&1; then
    vgl=$(curl -fsSL https://api.github.com/repos/VirtualGL/virtualgl/releases/latest | grep -o 'https://[^"]*amd64\.deb' | head -1)
    [ -n "$vgl" ] && curl -fsSL "$vgl" -o /tmp/virtualgl.deb && apt-get install -y -qq /tmp/virtualgl.deb >>/tmp/dotop-desktop.log 2>&1
  fi
fi

# 1b. Everyday tools for the AI and the terminal, in the background while the engines install: jq, zip and unzip,
# ripgrep, Python's pip and venv (git, curl and Python come with the image; git is put in if it is ever missing).
if [ -z "${DOTOP_SKIP_INSTALL:-}" ] && command -v apt-get >/dev/null 2>&1; then
  command -v git >/dev/null 2>&1 || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends git; } >/tmp/dotop-git.log 2>&1
  ( export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq --no-install-recommends jq zip unzip ripgrep python3-pip python3-venv ) >/tmp/dotop-tools.log 2>&1 &
fi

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
    [ "$(uname -m)" = "x86_64" ] || { echo "Blender для Linux собирается под x86_64 — запусти компьютер «Мощный», «Студия» или с видеокартой"; exit 1; }
    [ -x "$HOME/tools/blender" ] && { echo "Blender уже установлен: ~/tools/blender"; exit 0; }
    url=$(curl -fsSL https://download.blender.org/release/ | grep -o 'Blender[0-9.]*/' | sort -V | tail -1)
    file=$(curl -fsSL "https://download.blender.org/release/$url" | grep -o 'blender-[0-9.]*-linux-x64\.tar\.xz' | sort -V | tail -1)
    curl -fL "https://download.blender.org/release/$url$file" | tar -xJ && ln -sf "$HOME/tools/${file%.tar.xz}/blender" "$HOME/tools/blender"
    echo "Blender: ~/tools/blender -b сцена.blend -o //кадр -f 1" ;;
  godot)
    [ -x "$HOME/tools/godot" ] && { echo "Godot уже установлен: ~/tools/godot"; exit 0; }
    arch=$([ "$(uname -m)" = "x86_64" ] && echo x86_64 || echo arm64)
    curl -fL -o godot.zip "https://github.com/godotengine/godot/releases/download/4.3-stable/Godot_v4.3-stable_linux.$arch.zip" && unzip -oq godot.zip && rm godot.zip && ln -sf "$HOME/tools/Godot_v4.3-stable_linux.$arch" "$HOME/tools/godot"
    echo "Godot: ~/tools/godot --headless --path проект --export-release Web build/index.html" ;;
  unity)
    # Unity Hub from Unity's own repository; the person signs in with their Unity account in its window.
    if ! command -v unityhub >/dev/null 2>&1; then
      curl -fsSL https://hub.unity3d.com/linux/keys/public | gpg --dearmor -o /usr/share/keyrings/Unity_Technologies_ApS.gpg
      echo "deb [signed-by=/usr/share/keyrings/Unity_Technologies_ApS.gpg] https://hub.unity3d.com/linux/repos/deb stable main" > /etc/apt/sources.list.d/unityhub.list
      apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq unityhub
    fi
    echo "Unity Hub: unityhub --no-sandbox — войди своим аккаунтом Unity в окне" ;;
  *) echo "dotop-tools blender | godot | unity" ;;
esac
TOOLS
  chmod +x /usr/local/bin/dotop-tools
fi
export PATH="$HOME/tools:$PATH"

# 3b. The desktop of a computer with a card: a VNC server on localhost only (the agent brings it to the browser),
# Xfce on it, and launchers that start the programs through VirtualGL, so they draw on the card.
if [ -n "${DOTOP_GPU:-}" ] && command -v Xvnc >/dev/null 2>&1; then
  Xvnc :1 -geometry 1600x900 -depth 24 -SecurityTypes None -localhost -rfbport 5901 -AlwaysShared >/tmp/dotop-xvnc.log 2>&1 &
  sleep 2
  ( export DISPLAY=:1; dbus-launch --exit-with-session startxfce4 >/tmp/dotop-xfce.log 2>&1 & )
  export DOTOP_SCREEN_PORT=5901
  gl=$(command -v vglrun >/dev/null 2>&1 && echo "vglrun -d egl " || echo "")
  mkdir -p "$WORK/Desktop"
  launcher() { printf '[Desktop Entry]\nType=Application\nName=%s\nExec=xfce4-terminal --hold -e "bash -lc %s"\nIcon=%s\nTerminal=false\n' "$1" "'$2'" "$3" > "$WORK/Desktop/$4.desktop"; chmod +x "$WORK/Desktop/$4.desktop"; }
  launcher "Blender" "dotop-tools blender >/dev/null && ${gl}\$HOME/tools/blender" applications-graphics blender
  launcher "Godot" "dotop-tools godot >/dev/null && ${gl}\$HOME/tools/godot" applications-games godot
  launcher "Unity Hub" "dotop-tools unity >/dev/null && ${gl}unityhub --no-sandbox" applications-development unity
  echo "dotop: рабочий стол готов, видеокарта: $(nvidia-smi --query-gpu=name --format=csv,noheader 2>/dev/null || echo нет)"
fi

# 3b. git: who commits (the person's name; GitHub's private address once GitHub is connected on the site), «main»
# for new repositories, and github.com through the GitHub connected to the dotop account — git push and pull work
# in the terminal and for the AI with no sign-in here. The helper asks the site each time, so a GitHub connected or
# disconnected later counts at once; the token is never written to disk.
if command -v git >/dev/null 2>&1; then
  git config --global init.defaultBranch main
  git config --global pull.ff only
  ident=$(api "$DOTOP_SERVER/api/agent/box/git" 2>/dev/null)
  if [ -n "$ident" ]; then
    field() { printf '%s' "$ident" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s)[process.argv[1]]||""))}catch{}})' "$1"; }
    current=$(git config --global user.email 2>/dev/null)
    # The person's own setting stays; dotop's address is replaced by GitHub's once GitHub is connected.
    if [ -z "$current" ] || [[ "$current" == *@users.noreply.dotop.app ]]; then
      git config --global user.name "$(field name)"
      git config --global user.email "$(field email)"
    fi
  fi
  if [ -w /usr/local/bin ]; then
    cat > /usr/local/bin/dotop-git-credential <<HELPER
#!/bin/bash
# git asks for github.com: the token of the GitHub connected to the dotop account (nothing when none is)
[ "\$1" = get ] || exit 0
cat >/dev/null
curl -fsS -H "Authorization: Bearer $DOTOP_TOKEN" "$DOTOP_SERVER/api/agent/github/credential" 2>/dev/null
HELPER
    chmod 700 /usr/local/bin/dotop-git-credential
    git config --global credential.https://github.com.helper /usr/local/bin/dotop-git-credential
  fi
fi

# 4. The agent, set up from the environment: the same program as on a person's computer
curl -fsSL "$DOTOP_SERVER/agent.mjs" -o /tmp/dotop-agent.mjs || { echo "dotop: агент не скачался"; exit 1; }
mkdir -p "$WORK/projects"
# Projects made with «Новый проект» before agent 0.16.1 live in ~/prostim-projects: they are the person's too.
legacy=$(ls -A "$WORK/prostim-projects" 2>/dev/null)
[ -n "$(ls -A "$WORK/projects")" ] || [ -n "$legacy" ] || mkdir -p "$WORK/projects/мой-проект"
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
for dir in "$WORK"/projects/*/ "$WORK"/prostim-projects/*/; do [ -d "$dir" ] && dirs+=(--dir "${dir%/}"); done

# 5. Saving: the whole home without caches and installed packages (they come back with npm install). It is the
# person's own disk, so the sign-ins of Claude Code and Codex to their own accounts stay too: the next start
# needs no new sign-in.
save() {
  tar --exclude='./.npm' --exclude='./.cache' --exclude='node_modules' --exclude='./.prostim' \
    --exclude='./.codex/auth.json.lock' \
    --exclude='./Unity' --exclude='./.cache' --exclude='./.local/share/Trash' \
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

# 6. Self-shutdown. Normally the server stops the computer: after 20 idle minutes, on «Остановить», when the
# balance runs out. If the server is down, or has lost track of this computer, nobody would, and the machine
# would run and cost money for days. So every minute (DOTOP_ALIVE_SECONDS) the computer asks the server whether it should still run.
# Stopped or unknown to the server for 5 checks in a row, or no answer at all for DOTOP_LOST_MINUTES (30 by
# default; a deploy takes a minute or two), it stops the agent, saves its files if it still can and ends this
# script: a Fargate task ends with it, a machine with a card shuts down and is deleted. A server without this
# check (an answer of 404) counts as an answer, so it changes nothing there.
# >>> watchdog (tests/box-watchdog.test.mjs runs this block on its own)
lost_limit="${DOTOP_LOST_MINUTES:-30}"
( lost=0; unwanted=0; answer="$WORK/.prostim/alive"
  while sleep "${DOTOP_ALIVE_SECONDS:-60}"; do
    code=$(curl -s -o "$answer" -w '%{http_code}' -m 20 -H "Authorization: Bearer $DOTOP_TOKEN" "$DOTOP_SERVER/api/agent/box/alive" 2>/dev/null)
    case "$code" in
      200) lost=0; if grep -q '"keep":false' "$answer"; then unwanted=$((unwanted + 1)); else unwanted=0; fi ;;
      401|403) lost=0; unwanted=$((unwanted + 1)) ;;
      404) lost=0; unwanted=0 ;;
      *) lost=$((lost + 1)) ;;
    esac
    if [ "$unwanted" -ge 5 ]; then echo "dotop: сервер считает компьютер остановленным — выключаюсь"; kill "$agent" 2>/dev/null; exit 0; fi
    if [ "$lost" -ge "$lost_limit" ]; then echo "dotop: нет связи с сервером $lost_limit минут — выключаюсь"; kill "$agent" 2>/dev/null; exit 0; fi
  done ) &
watchdog=$!
# <<< watchdog

stopping() { kill "$agent" 2>/dev/null; kill "$saver" 2>/dev/null; kill "$watchdog" 2>/dev/null; wait "$agent" 2>/dev/null; save; exit 0; }
trap stopping TERM INT
wait "$agent"
kill "$saver" 2>/dev/null
kill "$watchdog" 2>/dev/null
save
