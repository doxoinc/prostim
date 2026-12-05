#!/bin/bash
# Installs ffmpeg for the server's video compression (site/server/video.mjs) when it is missing: the static Linux
# build that ffmpeg.org links to (johnvansickle.com), checked against the MD5 published beside it. Amazon Linux 2023
# has no ffmpeg package. Run as root by deploy.sh; a failure is reported but does not stop the deploy — without
# ffmpeg the server refuses videos above their quality and keeps the rest as they are.
set -euo pipefail
[ -x /usr/local/bin/ffmpeg ] && exit 0
case "$(uname -m)" in
  aarch64) arch=arm64 ;;
  x86_64) arch=amd64 ;;
  *) echo "ffmpeg: no static build for $(uname -m)" >&2; exit 1 ;;
esac
command -v xz >/dev/null || dnf install -y -q xz
name="ffmpeg-release-${arch}-static.tar.xz"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
curl -fsSL --retry 3 --max-time 300 -o "$name" "https://johnvansickle.com/ffmpeg/releases/$name"
curl -fsSL --retry 3 --max-time 60 -o "$name.md5" "https://johnvansickle.com/ffmpeg/releases/$name.md5"
md5sum -c --quiet "$name.md5"
tar -xJf "$name"
dir=$(find . -maxdepth 1 -type d -name 'ffmpeg-*-static' | head -1)
install -m 755 "$dir/ffmpeg" "$dir/ffprobe" /usr/local/bin/
/usr/local/bin/ffmpeg -hide_banner -version | head -1
