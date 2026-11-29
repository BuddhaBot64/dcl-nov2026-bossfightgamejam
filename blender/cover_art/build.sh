#!/bin/bash
# Rebuilds the cover art: COVER_TMP=<scratch folder> bash blender/cover_art/build.sh "draft A B C CP D E" "A B C E"
cd "$(dirname "$0")/../.."
export COVER_DOT=${COVER_DOT:-0.669,0.728} COVER_BALL=${COVER_BALL:-0.17}   # where the memo's i is dotted (cover 4)
B="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
F="WROTE|Error:|Trace|, line|MISS|RIBBON"
node blender/cover_art/textures.mjs
[ -n "$1" ] && "$B" -b --factory-startup -P blender/cover_art/scenes.py -- $1 2>&1 | grep -E "$F"
[ -n "$2" ] && "$B" -b --factory-startup -P blender/cover_art/titles.py -- $2 2>&1 | grep -E "$F"
node blender/cover_art/compose.mjs
