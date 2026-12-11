# Strip

A thin, dark bar in the GNOME top bar. One line when it is closed. It opens when
your mouse touches it, and closes when you move away.

It shows:

- What is playing right now: title, artist, play/pause and next. It reads this
  from the system media channel (MPRIS over D-Bus), so Spotify, Brave, Chrome and
  other players all work. No account and no key.
- A 20 minute timer: one click starts it, one click stops it. A notification
  shows when it ends.
- The time and the day.
- The battery, and a soft warning under 20% when the laptop is not charging.

## Install

No administrator rights are needed. Everything lives in this folder.

```bash
cd ~/Strip
./install.sh
```

That links this folder into
`~/.local/share/gnome-shell/extensions/strip@visal.local` and turns the
extension on.

If it does not appear, press `Alt+F2`, type `r` and press Enter on an X11
session, or log out and log in again on Wayland. On Wayland you can also just
open the Extensions app and turn "Strip" on.

## Remove

1. Turn the switch off: `gnome-extensions disable strip@visal.local`
   (or use the Extensions app).
2. Delete the folder: `rm -rf ~/Strip`

## Files

- `metadata.json` — name, id and the GNOME version it runs on.
- `extension.js` — all the logic: music, timer, clock, battery.
- `stylesheet.css` — the dark look.
- `install.sh` — links and turns it on.

## Notes

- It never uses the internet.
- It sends no data anywhere.
- The battery comes from UPower on the system bus. The music comes from MPRIS on
  your own session bus.
