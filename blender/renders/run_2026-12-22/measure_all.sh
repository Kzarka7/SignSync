#!/bin/bash
# measure_all.sh FILE.blend OUTPREFIX N LABEL...  : N parallel Blenders
cd /c/Users/johng/Documents/Softwares/SignSync/blender; B="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"; R=renders/run_2026-12-22
F=$1;O=$2;N=$3;shift 3;L=("$@")
for k in $(seq 0 $((N-1)));do s="";for i in "${!L[@]}";do [ $((i%N)) = $k ]&&s="$s ${L[$i]}";done
[ -n "$s" ]&&"$B" -b "$F" --python $R/measure.py -- $R/$O.$k.jsonl $s >$R/logs/$O.$k.log 2>&1 & done;wait;cat $R/$O.?.jsonl|wc -l
