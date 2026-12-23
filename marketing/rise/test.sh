#!/bin/zsh
# test.sh <folder> shot:frames … — a few small pictures of each
cd ${0:A:h}; O=$1; shift; for a in $@; do s=${a%%:*}; rm -rf $O/$s; /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P run.py -- $s --frames ${a#*:} --scale ${SCALE:-28} --samples 10 --out $O/$s 2>&1 | grep -E "BUILT|FRAME|Error|Traceback|line [0-9]+, in" ; done
