#!/usr/bin/env bash
# Builds OpenSpoty for Linux (x86_64): dist-linux/OpenSpoty-Linux.tar.gz, the folder a friend
# unpacks and starts with ./openspoty. Runs on Linux (the GitHub workflow .github/workflows/linux.yml),
# after the web app (app/dist) and the engine (pc-engine installDist) are built.
#
# Inside, like the Windows zip: app/python (CPython 3.12, python-build-standalone), app/java
# (a Java 21 runtime cut with jlink), app/engine (pc-engine), app/bridge, app/dist (the web app),
# app/models, app/resources (ffmpeg, separate.py); openspoty (the launcher) and its icon.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CACHE="${OPENSPOTY_CACHE:-$ROOT/tools/linux/cache}"
OUT="${OPENSPOTY_PACKAGE_OUT:-$ROOT/dist-linux}"
PKG="$OUT/OpenSpoty"
# CPython for Linux that runs anywhere (glibc 2.17+), from astral-sh/python-build-standalone
PY_URL="https://github.com/astral-sh/python-build-standalone/releases/download/20261211/cpython-3.12.16+20261211-x86_64-unknown-linux-gnu-install_only.tar.gz"
# a static ffmpeg (no system libraries needed)
FFMPEG_URL="https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz"
ENGINE_LIB="$ROOT/pc-engine/build/install/pc-engine/lib"
mkdir -p "$CACHE" "$OUT"

[ -f "$ROOT/app/dist/index.html" ] || { echo "manca app/dist: esegui prima la build dell'app"; exit 1; }
[ -d "$ENGINE_LIB" ] || { echo "manca pc-engine: esegui prima ./gradlew installDist"; exit 1; }
# the Java runtime in the package is cut from your JDK (21 to 27): jdeps and jlink from JAVA_HOME, or the PATH
JDK_BIN="${JAVA_HOME:+$JAVA_HOME/bin/}"
command -v "${JDK_BIN}jlink" >/dev/null 2>&1 || { echo "manca jlink: serve un JDK (dal 21 al 27), non solo il JRE" >&2; exit 1; }

if [ ! -x "$CACHE/python/bin/python3" ]; then
  echo "· Python"
  curl -fsSL "$PY_URL" | tar xz -C "$CACHE"
fi

if [ ! -x "$CACHE/ffmpeg" ]; then
  echo "· ffmpeg"
  mkdir -p "$CACHE/ffmpeg-dl"
  curl -fsSL "$FFMPEG_URL" | tar xJ -C "$CACHE/ffmpeg-dl"
  cp "$CACHE"/ffmpeg-dl/ffmpeg-*-static/ffmpeg "$CACHE/ffmpeg"
  rm -rf "$CACHE/ffmpeg-dl"
fi

if [ ! -x "$CACHE/java/bin/java" ]; then
  echo "· Java (jlink)"
  MODS=$("${JDK_BIN}jdeps" --ignore-missing-deps --print-module-deps --multi-release 21 "$ENGINE_LIB"/*.jar)
  "${JDK_BIN}jlink" --add-modules "$MODS,jdk.crypto.ec,jdk.localedata" --strip-debug --no-man-pages --no-header-files \
    --compress=zip-6 --output "$CACHE/java"
fi

echo "· cartella"
rm -rf "$PKG"
mkdir -p "$PKG/app/bridge" "$PKG/app/models" "$PKG/app/resources/python" "$PKG/app/resources/ffmpeg" "$PKG/app/engine"
cp -a "$CACHE/python" "$PKG/app/python"
echo "· cryptography (TLS del Bridge)"
"$PKG/app/python/bin/python3" -m pip install --quiet --no-cache-dir --disable-pip-version-check cryptography==49.0.0
cp -a "$CACHE/java" "$PKG/app/java"
cp -a "$ENGINE_LIB" "$PKG/app/engine/lib"
cp "$ROOT"/bridge/{stemkit_bridge.py,pc_app.py,portable.py} "$PKG/app/bridge/"
cp "$ROOT/tools/pc/separate.py" "$PKG/app/resources/python/"
cp "$CACHE/ffmpeg" "$PKG/app/resources/ffmpeg/ffmpeg"
cp "$ROOT/app/android/app/src/main/assets/models/btc_voca.onnx" "$PKG/app/models/"
cp -a "$ROOT/app/dist" "$PKG/app/dist"
cp "$ROOT/LICENSE" "$PKG/LICENSE.txt"
cp "$ROOT/tools/linux/LEGGIMI.txt" "$PKG/LEGGIMI.txt"
cp "$ROOT/tools/linux/openspoty" "$PKG/openspoty"
cp "$ROOT/tools/linux/openspoty.png" "$PKG/openspoty.png"
chmod +x "$PKG/openspoty" "$PKG/app/resources/ffmpeg/ffmpeg"
find "$PKG" -name __pycache__ -type d -prune -exec rm -rf {} +

echo "· tar.gz"
rm -f "$OUT/OpenSpoty-Linux.tar.gz"
tar -C "$OUT" -czf "$OUT/OpenSpoty-Linux.tar.gz" OpenSpoty
ls -la "$OUT/OpenSpoty-Linux.tar.gz"
