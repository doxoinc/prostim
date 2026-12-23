#!/bin/zsh
# Blender draws the film, one scene after another: ./draw.sh [scale] [samples] [folder]. Frames that exist are kept.
# ONLY="feed,rate --again" draws just these.
cd ${0:A:h}; S=${1:-100}; Q=${2:-16}; O=${3:-out/frames}; mkdir -p out/log
[[ -n $ONLY ]] && JOBS=(${(s:,:)ONLY}) || JOBS=(mess post feed play rate shelf fix wave reward tree spiral end)
for j in $JOBS; do n=${j%% *}; s=$S; q=$Q; [[ $n == end && $S -gt 70 ]] && s=72 q=20
  for try in 1 2 3; do caffeinate -i /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P run.py -- ${=j} --scale $s --samples $q --out $O/$n > out/log/$n.txt 2>&1 && ! grep -q Traceback out/log/$n.txt && break; done; echo "$n $(ls $O/$n | wc -l)"
done
