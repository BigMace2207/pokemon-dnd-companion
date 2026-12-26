#!/bin/sh
# Rebuilds the hut from its scripts: sh models/build.sh <a temp folder>   (three to six minutes, most of it baking light at 4096 x 4096 on the graphics card)
set -e; cd "$(dirname "$0")/.."; mkdir -p "$1/bake"
python "${BLENDER_GEN:-$HOME/Second-Brain/scripts/blender_gen.py}" build models/hut.py --out "$1/hut.glb" --origin keep --force --timeout 900 --param bake=true --param bakedir="$1/bake"
python models/encode_bake.py "$1/bake"; python models/pack_glb.py "$1/hut.glb" public/models/hut.pack.gz
