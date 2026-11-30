#!/usr/bin/env bash
# Shareable copy of a film master: 1080p, 30 fps, x264 CRF 23, AAC 160k, faststart (plays while downloading).
# usage: bash share_copy.sh <master.mp4> [out.mp4]     → default out: <master>-share.mp4
# Proves the master is untouched: prints its SHA-1 before and after and fails if they differ.
set -euo pipefail
in="$1"; out="${2:-${in%.mp4}-share.mp4}"
before=$(sha1sum "$in" | cut -d' ' -f1)
ffmpeg -hide_banner -loglevel error -y -i "$in" -vf fps=30 -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p \
  -c:a aac -b:a 160k -movflags +faststart "$out"
after=$(sha1sum "$in" | cut -d' ' -f1)
[ "$before" = "$after" ] || { echo "MASTER CHANGED: $before -> $after" >&2; exit 1; }
echo "master unchanged  $after  $in ($(du -h "$in" | cut -f1))"
echo "share copy        $out ($(du -h "$out" | cut -f1)), $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out") s"
