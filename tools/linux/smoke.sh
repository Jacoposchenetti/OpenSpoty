#!/usr/bin/env bash
# Tries the Linux package for real (on the GitHub runner): unpacks it in a clean folder, starts
# it like a user would (the launcher, bridge only), opens the app, and has the Java engine
# recognise the chords of a few seconds of audio made with the bundled ffmpeg.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TGZ="${1:-$ROOT/dist-linux/OpenSpoty-Linux.tar.gz}"
T="$(mktemp -d)"
export HOME="$T/home" OPENSPOTY_PORT=18777
mkdir -p "$HOME"
tar xzf "$TGZ" -C "$T"
APP="$T/OpenSpoty"
URL="http://127.0.0.1:$OPENSPOTY_PORT"

echo "· launcher (bridge only)"
"$APP/openspoty" --background &
LAUNCHER=$!
trap 'kill $LAUNCHER 2>/dev/null; pkill -f "$APP/app/" 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -fs -m 1 "$URL/api/ping" >/dev/null && break; sleep 1; done
curl -fs "$URL/api/ping"; echo

echo "· the app page"
PAGE="$(curl -fs "$URL/")"
grep -q '__OPENSPOTY_PORTABLE__=1' <<<"$PAGE" || { echo "manca il flag portable"; exit 1; }
grep -q '__OPENSPOTY_OS__="linux"' <<<"$PAGE" || { echo "manca il flag linux"; exit 1; }
echo ok

echo "· data where the launcher put it"
test -d "$HOME/.local/share/OpenSpoty/library" && test -f "$HOME/.local/share/OpenSpoty/bridge.log"
echo ok

echo "· engine: chords of 6 s of A major and 6 s of D major (ffmpeg + Java + ONNX)"
WAV="$T/test.wav"
"$APP/app/resources/ffmpeg/ffmpeg" -v error -f lavfi -i "sine=f=220:d=6,aformat=channel_layouts=mono" \
  -f lavfi -i "sine=f=277.18:d=6" -f lavfi -i "sine=f=329.63:d=6" \
  -f lavfi -i "sine=f=293.66:d=6" -f lavfi -i "sine=f=369.99:d=6" -f lavfi -i "sine=f=440:d=6" \
  -filter_complex "[0][1][2]amix=inputs=3[a];[3][4][5]amix=inputs=3[d];[a][d]concat=n=2:v=0:a=1" -ar 44100 "$WAV"
# the engine stops when its input closes: a little Python keeps it open until the answer comes
OUT="$("$APP/app/python/bin/python3" - "$APP" "$WAV" <<'PY'
import json, subprocess, sys
app, wav = sys.argv[1], sys.argv[2]
p = subprocess.Popen([f"{app}/app/java/bin/java", "-cp", f"{app}/app/engine/lib/*", "app.stemkitmobile.PcEngine"],
                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
p.stdin.write(json.dumps({"id": 1, "op": "chords", "path": wav, "ffmpeg": f"{app}/app/resources/ffmpeg/ffmpeg",
                          "model": f"{app}/app/models/btc_voca.onnx"}) + "\n")
p.stdin.flush()
for line in p.stdout:
    if '"result"' in line or '"ok":false' in line:
        print(line.strip())
        break
p.kill()
PY
)"
echo "$OUT" | head -c 600; echo
grep -q '"ok":true' <<<"$OUT" || { echo "il motore non ha risposto bene"; exit 1; }
echo
echo "tutto ok"
