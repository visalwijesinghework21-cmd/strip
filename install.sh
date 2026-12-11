#!/usr/bin/env bash
# Link Strip into your GNOME extensions folder and turn it on.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['uuid'])" "$SRC/metadata.json")"
DEST_DIR="$HOME/.local/share/gnome-shell/extensions"
DEST="$DEST_DIR/$UUID"

mkdir -p "$DEST_DIR"
if [ -d "$DEST" ] && [ ! -L "$DEST" ]; then
    rm -rf "$DEST"
fi
ln -sfn "$SRC" "$DEST"

echo "Linked: $DEST -> $SRC"

if gnome-extensions enable "$UUID" 2>/dev/null; then
    echo "Switch: on"
else
    echo "Switch: it is on in your settings. GNOME loads a new extension at your next login."
fi

gnome-extensions info "$UUID" 2>/dev/null || true
