#!/bin/sh
# Telecharge les binaires llama.cpp (version figee) pour chaque plateforme dans resources/llama/
set -e
V=b13077; U=https://github.com/ggml-org/llama.cpp/releases/download/$V
cd "$(dirname "$0")/.."; mkdir -p resources/llama; cd resources/llama
get() { # dossier archive
  [ -f "$1/.ok" ] && return 0
  rm -rf "$1" tmp; mkdir -p "$1" tmp; curl -sfL -o tmp/a "$U/$2"
  case "$2" in *.zip) python3 -c "import zipfile;zipfile.ZipFile('tmp/a').extractall('tmp')" ;; *) tar xzf tmp/a -C tmp ;; esac
  rm tmp/a; d=$(dirname "$(find tmp -name 'llama-server*' | head -1)"); mv "$d"/* "$1"/; rm -rf tmp; touch "$1/.ok"; echo "$1 ok"
}
get win-cpu llama-$V-bin-win-cpu-x64.zip
get win-vulkan llama-$V-bin-win-vulkan-x64.zip
get linux-cpu llama-$V-bin-ubuntu-x64.tar.gz
get linux-vulkan llama-$V-bin-ubuntu-vulkan-x64.tar.gz
get mac-metal llama-$V-bin-macos-arm64.tar.gz
