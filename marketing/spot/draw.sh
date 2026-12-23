#!/bin/zsh
# All the shots, one Blender at a time: two run out of memory in full size on 16 GB. ./draw.sh [scale %] [samples] [workers]
# ONLY="logo --again,hall --frames 20-81 --again" ./draw.sh draws just these. Frames that exist are kept; a shot that broke off is started again from where it stopped.
cd ${0:A:h}; B=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}; mkdir -p out/log; Q=$(mktemp -d); SCALE=${1:-100}; SAMPLES=${2:-24}
one() { local a=(${=1}) try n; for try in 1 2 3 4; do $B -b --factory-startup -P run.py -- $a --scale $SCALE --samples $SAMPLES > out/log/$a[1]-$a[3].txt 2>&1; grep -qE "Insufficient Memory|Traceback|Error: " out/log/$a[1]-$a[3].txt || break; echo "again: $1"; sleep 5; done; echo "$1 $(ls out/frames/$a[1] | wc -l | tr -d ' ') $(date +%T)"; }
[[ -n $ONLY ]] && JOBS=(${(s:,:)ONLY}) || JOBS=("world --frames 0-57" hall "world --frames 58-116 --late" logo wave award grow rocket jar bug arms phone press key end)
worker() { local i; for i in {1..$#JOBS}; do mkdir $Q/$i 2>/dev/null && one $JOBS[$i]; done; }
for k in {1..${3:-1}}; do worker & sleep 3; done; wait
