#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
	echo 'usage: preview.sh <diagram.svg> <output-dir>' >&2
	exit 1
fi

svg=$1
out=$2
mkdir -p "$out"

width=$(sed -n 's/.*<svg [^>]*width="\([0-9]*\)".*/\1/p' "$svg" | head -n 1)
height=$(sed -n 's/.*<svg [^>]*height="\([0-9]*\)".*/\1/p' "$svg" | head -n 1)
side=$height
if [ "$width" -lt "$side" ]; then side=$width; fi

crop() {
	name=$1
	x=$2
	y=$3
	sed "s/viewBox=\"0 0 $width $height\"/viewBox=\"$x $y $side $side\"/; s/width=\"$width\" height=\"$height\" /width=\"$side\" height=\"$side\" /" "$svg" > "$out/$name.svg"
	qlmanage -t -s "$side" -o "$out" "$out/$name.svg" > /dev/null 2>&1
	echo "$out/$name.svg.png"
}

crop start 0 0
if [ "$width" -gt "$side" ]; then
	crop right $((width - side)) 0
fi
if [ "$height" -gt "$side" ]; then
	crop bottom 0 $((height - side))
fi
