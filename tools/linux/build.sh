#!/usr/bin/env bash
# OpenSpoty for Linux from the source, in one go: the web app (Vite), the engine (Gradle),
# then the package (tools/linux/package.sh) -> dist-linux/OpenSpoty-Linux.tar.gz
#
# Needs: Node.js 20+ with npm, a JDK from 21 to 27 (Gradle downloads Java 21 for the engine
# by itself if yours is another one), curl, tar, xz. Ready-made packages are in the GitHub
# releases (OpenSpoty-Linux.tar.gz): building is only needed to change the code.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

need() { command -v "$1" >/dev/null 2>&1 || { echo "Manca $1: $2" >&2; exit 1; }; }
need node "installa Node.js 20 o più recente"
need npm "installa npm (di solito insieme a Node.js)"
need curl "installa curl"
need xz "installa xz (xz-utils)"
JAVA_BIN="${JAVA_HOME:+$JAVA_HOME/bin/}java"
command -v "$JAVA_BIN" >/dev/null 2>&1 || { echo "Manca Java: installa un JDK dal 21 al 27 (per esempio jdk21-openjdk)" >&2; exit 1; }
JV=$("$JAVA_BIN" -XshowSettings:properties -version 2>&1 | sed -n 's/^ *java.specification.version = //p')
if [ "${JV%%.*}" -lt 21 ] || [ "${JV%%.*}" -gt 27 ]; then
  echo "Serve un JDK dal 21 al 27 (trovato Java $JV). Imposta JAVA_HOME su un JDK adatto." >&2
  exit 1
fi
NV=$(node -p 'process.versions.node.split(".")[0]')
[ "$NV" -ge 20 ] || { echo "Serve Node.js 20 o più recente (trovato $(node -v))" >&2; exit 1; }

echo "== 1/3 app (Vite)"
(cd "$ROOT/app" && npm ci --no-audit --no-fund && npx vite build)

echo "== 2/3 motore (Gradle, Java $JV)"
(cd "$ROOT/pc-engine" && bash ./gradlew -q installDist)

echo "== 3/3 pacchetto"
bash "$ROOT/tools/linux/package.sh"
echo "Fatto: estrai dist-linux/OpenSpoty-Linux.tar.gz e avvia OpenSpoty/openspoty"
