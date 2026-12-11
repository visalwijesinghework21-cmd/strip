#!/usr/bin/env bash
# Put Strip into your GNOME extensions folder and turn it on.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['uuid'])" "$SRC/metadata.json")"
DEST_DIR="$HOME/.local/share/gnome-shell/extensions"
DEST="$DEST_DIR/$UUID"

mkdir -p "$DEST_DIR"
ln -sfn "$SRC" "$DEST"

echo "Linked: $DEST -> $SRC"

if gnome-extensions enable "$UUID" 2>/dev/null; then
    echo "Switch: on"
else
    echo "Switch: could not turn on from here. Run: gnome-extensions enable $UUID"
fi

gnome-extensions info "$UUID" || true
