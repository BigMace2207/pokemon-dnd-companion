#!/bin/sh
# Rebuilds the hut from its scripts: sh models/build.sh <a temp folder>   (about three minutes: most of it is baking light at 4096 x 4096)
set -e; cd "$(dirname "$0")/.."; mkdir -p "$1/bake"
python "${BLENDER_GEN:-$HOME/Second-Brain/scripts/blender_gen.py}" build models/hut.py --out "$1/hut.glb" --origin keep --force --param bake=true --param bakedir="$1/bake"
python models/encode_bake.py "$1/bake"; python models/pack_glb.py "$1/hut.glb" public/models/hut.glb.gz
