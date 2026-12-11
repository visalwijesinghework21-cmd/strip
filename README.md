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

That makes a link at
`~/.local/share/gnome-shell/extensions/strip@visal.local` that points back to
this folder, and turns the extension on.

GNOME only reads the extensions folder when you log in. So after the first
install, log out and log in once (or reboot). Strip then starts by itself at
every login.

If it does not appear, open the Extensions app and check that "Strip" is on.
On Wayland there is no other way to reload it: log out and log in again.

## Remove

1. Turn the switch off: `gnome-extensions disable strip@visal.local`
   (or use the Extensions app).
2. Delete the folder: `rm -rf ~/Strip`
3. Remove the dead link:
   `rm ~/.local/share/gnome-shell/extensions/strip@visal.local`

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
