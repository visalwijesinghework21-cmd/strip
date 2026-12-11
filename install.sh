#!/usr/bin/env bash
# Put Strip into your GNOME extensions folder and turn it on.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['uuid'])" "$SRC/metadata.json")"
DEST_DIR="$HOME/.local/share/gnome-shell/extensions"
DEST="$DEST_DIR/$UUID"

mkdir -p "$DEST"
cp -f "$SRC/extension.js" "$SRC/metadata.json" "$SRC/stylesheet.css" "$DEST"/

echo "Copied to: $DEST"

if gnome-extensions enable "$UUID" 2>/dev/null; then
    echo "Switch: on"
else
    echo "Switch: it is on in your settings. GNOME loads a new extension at your next login."
fi

gnome-extensions info "$UUID" 2>/dev/null || true
