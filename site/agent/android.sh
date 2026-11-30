#!/bin/bash
# dotop on Android, in Termux: one command prepares Termux, installs the AI engines and connects the phone.
#   curl -fsSL https://сайт/android.sh -o ~/dotop.sh && bash ~/dotop.sh --server https://сайт --code КОД \
#     [--allow read|edit|full] [--keep-awake] [--godot]
# --godot puts the project where Godot Editor for Android opens it (shared storage, Godot/моя-игра); everything
# else goes to the agent as is. Running it again is safe: what is installed is not installed twice.
set -e
server=""
godot=0
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --godot) godot=1 ;;
    --server) server="${2:-}"; args+=("$1" "${2:-}"); shift ;;
    *) args+=("$1") ;;
  esac
  shift
done
[ -n "$server" ] || { echo "dotop: нужен --server https://адрес-сайта"; exit 1; }
say() { printf '\n\033[1;35m▸\033[0m %s\n' "$*"; }

if ! command -v node >/dev/null || ! command -v git >/dev/null; then
  say "Ставлю Node.js и git — пара минут"
  yes | pkg update -y || true
  pkg install -y nodejs git
fi
# The engines: if one does not install on this phone, the agent works with the other.
if ! command -v claude >/dev/null; then
  say "Ставлю Claude Code"
  npm install -g @anthropic-ai/claude-code >/dev/null 2>&1 || echo "  Claude Code не поставился — не страшно"
fi
if ! command -v codex >/dev/null; then
  say "Ставлю Codex"
  npm install -g @openai/codex >/dev/null 2>&1 || echo "  Codex не поставился — не страшно"
fi

if [ "$godot" = 1 ]; then
  if [ ! -d "$HOME/storage/shared" ]; then
    say "Разреши Termux доступ к памяти телефона"
    termux-setup-storage || true
    for _ in $(seq 1 60); do [ -d "$HOME/storage/shared" ] && break; sleep 1; done
  fi
  dir="$HOME/storage/shared/Godot/моя-игра"
else
  dir="$HOME/projects/мой-проект"
fi
mkdir -p "$dir"

say "Скачиваю агента"
curl -fsSL "$server/agent.mjs" -o "$HOME/prostim-agent.mjs"
say "Подключаю телефон — держи Termux открытым. Потом хватит: node ~/prostim-agent.mjs"
cd "$dir"
exec node "$HOME/prostim-agent.mjs" "${args[@]}" --dir "$dir" --name "Телефон Android"
