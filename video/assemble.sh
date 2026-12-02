#!/usr/bin/env bash
# Frames (PNG) + score -> loudness-normalised H.264/AAC MP4.   usage: assemble.sh FRAMES_DIR OUT.mp4
set -euo pipefail
FR=${1:-/tmp/frames}; OUT=${2:-/home/user/mbs/marina_bay_sands_promo.mp4}
HERE=$(cd "$(dirname "$0")" && pwd); cd "$HERE"
python3 score.py cues.json /tmp/soundtrack.wav
M=$(ffmpeg -hide_banner -i /tmp/soundtrack.wav -af "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')
LN=$(echo "$M" | python3 -c "import json,sys;d=json.load(sys.stdin);print(f\"measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}\")")
ffmpeg -loglevel error -y -framerate 24 -i "$FR/f%05d.png" -i /tmp/soundtrack.wav -frames:v 1056 \
  -af "loudnorm=I=-16:TP=-1.5:LRA=11:$LN:linear=true,alimiter=limit=0.89:level=disabled,aresample=48000" \
  -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos,format=yuv420p" \
  -c:v libx264 -preset slow -crf ${CRF:-21} -profile:v high -level 4.1 -movflags +faststart \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 256k -shortest "$OUT"
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration -of default=nw=1 "$OUT"
