#!/bin/bash
# Makes him from scratch: ./all.sh WORK [SHEET_SIZE]
set -e; here=$(cd "$(dirname "$0")" && pwd); work=$1; mkdir -p "$work"
for t in mesh pattern skin paint volume; do [ "$work/$t" -nt "$here/$t.cpp" ] && [ "$work/$t" -nt "$here/shape.hpp" ] || clang++ -O3 -std=c++20 -ffast-math -o "$work/$t" "$here/$t.cpp" & done; wait
cd "$work"; if [ -n "$ONLY_SKIN" ]; then ./skin . full; ./skin . phone; elif [ -z "$SKIP_MESH" ]; then ./mesh .0036 raw-p.bin raw-i.bin; /Applications/Blender.app/Contents/MacOS/Blender -b -P "$here/unwrap.py" -- "$work" 72000 26000 2>&1 | grep -E "corners|sheet used|Error" | grep -v "uv = "; ./skin . full & ./skin . phone & ./volume depth.bin .005 > depth.json & wait; fi
./paint . "${2:-4096}"
