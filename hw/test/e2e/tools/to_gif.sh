#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 input-video output.gif" >&2
  exit 2
fi
input=$1
output=$2
mkdir -p "$(dirname "$output")"
tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

duration=$(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$input")
if [[ -z "$duration" ]]; then echo "Could not read video duration: $input" >&2; exit 1; fi
speed=$(python3 -c 'import sys; d=float(sys.argv[1]); print(max(1.0,d/19.0) if d>20 else 1.0)' "$duration")
if python3 -c 'import sys; raise SystemExit(0 if float(sys.argv[1])>1 else 1)' "$speed"; then
  echo "Speeding video by ${speed}x to fit the 20 second limit"
fi

for fps in 10 8 6 4 2; do
  for colors in 256 192 128 96 64 48 32 24 16; do
    filters="setpts=PTS/${speed},fps=${fps},scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=${colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer"
    ffmpeg -hide_banner -loglevel error -y -i "$input" -filter_complex "$filters" -loop 0 "$tmpdir/out.gif"
    bytes=$(stat -c %s "$tmpdir/out.gif")
    gif_duration=$(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$tmpdir/out.gif")
    if (( bytes < 3000000 )) && python3 -c 'import sys; raise SystemExit(0 if float(sys.argv[1])<=20 else 1)' "$gif_duration"; then
      mv "$tmpdir/out.gif" "$output"
      echo "Created $output (${bytes} bytes, ${gif_duration}s, ${fps} fps, ${colors} colors, width 960)"
      exit 0
    fi
  done
done
echo "Could not meet GIF limits (3 MB and 20 seconds): $input" >&2
exit 1
