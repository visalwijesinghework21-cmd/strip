// Strip — a thin bar for the GNOME top bar.
// Shows: what is playing (MPRIS), a 20 minute timer, the time and day, the battery.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';
const MPRIS_PATH = '/org/mpris/MediaPlayer2';
const MPRIS_IFACE = 'org.mpris.MediaPlayer2.Player';

const TIMER_SECONDS = 20 * 60;
const BATTERY_LOW = 20;

function two(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatSeconds(total) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${two(m)}:${two(s)}`;
}

const StripButton = GObject.registerClass(
class StripButton extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Strip');

        this._players = new Map();
        this._activeBus = null;
        this._ownerSub = 0;

        this._timerRunning = false;
        this._timerEndUs = 0;
        this._tickSource = 0;

        this._hoverOpenId = 0;
        this._hoverCloseId = 0;
        this._buttonHovered = false;
        this._menuHovered = false;

        this._batteryProxy = null;
        this._batteryPct = null;
        this._batteryCharging = false;
        this._lowWarned = false;

        this._buildUI();
        this._connectHover();
        this._watchNames();
        this._watchPlayers();
        this._watchBattery();

        this._tickSource = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
        this._tick();
    }

    _buildUI() {
        this._label = new St.Label({
            text: 'Strip',
            style_class: 'strip-panel-label',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._label.clutter_text.set_ellipsize(Pango.EllipsizeMode.NONE);
        this.add_child(this._label);

        this.menu.actor.add_style_class_name('strip-menu');

        const item = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'strip-item',
        });
        this._root = new St.BoxLayout({style_class: 'strip-root'});

        const left = new St.BoxLayout({
            vertical: true,
            style_class: 'strip-col strip-left',
            x_expand: true,
        });

        left.add_child(new St.Label({text: 'NOW PLAYING', style_class: 'strip-eyebrow'}));

        this._titleLabel = new St.Label({text: 'Nothing playing', style_class: 'strip-title'});
        this._titleLabel.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
        left.add_child(this._titleLabel);

        this._artistLabel = new St.Label({text: 'Open Spotify or a browser player.', style_class: 'strip-artist'});
        this._artistLabel.clutter_text.set_ellipsize(Pango.EllipsizeMode.END);
        left.add_child(this._artistLabel);

        const controls = new St.BoxLayout({style_class: 'strip-controls'});
        this._playButton = this._makeButton('▶', () => this._playPause());
        this._nextButton = this._makeButton('⏭', () => this._next());
        this._timerButton = this._makeButton('Timer 20 min', () => this._toggleTimer(), 'strip-timer-btn');
        controls.add_child(this._playButton);
        controls.add_child(this._nextButton);
        controls.add_child(this._timerButton);
        left.add_child(controls);

        const right = new St.BoxLayout({
            vertical: true,
            style_class: 'strip-col strip-right',
            y_expand: false,
        });
        this._clockLabel = new St.Label({text: '--:--', style_class: 'strip-clock'});
        this._dateLabel = new St.Label({text: '', style_class: 'strip-date'});
        this._batteryLabel = new St.Label({text: '', style_class: 'strip-battery'});
        this._warnLabel = new St.Label({text: '', style_class: 'strip-warn'});
        this._warnLabel.visible = false;
        right.add_child(this._clockLabel);
        right.add_child(this._dateLabel);
        right.add_child(this._batteryLabel);
        right.add_child(this._warnLabel);

        this._root.add_child(left);
        this._root.add_child(right);
        item.add_child(this._root);
        this.menu.addMenuItem(item);
    }

    _makeButton(text, callback, extraClass = '') {
        const button = new St.Button({
            style_class: extraClass ? `strip-btn ${extraClass}` : 'strip-btn',
            can_focus: true,
            label: text,
            y_align: Clutter.ActorAlign.CENTER,
        });
        button.connect('clicked', () => callback());
        return button;
    }

    _connectHover() {
        this.connect('enter-event', () => {
            this._buttonHovered = true;
            this._scheduleOpen();
            return Clutter.EVENT_PROPAGATE;
        });
        this.connect('leave-event', () => {
            this._buttonHovered = false;
            this._scheduleClose();
            return Clutter.EVENT_PROPAGATE;
        });
        this.menu.actor.connect('enter-event', () => {
            this._menuHovered = true;
            if (this._hoverCloseId) {
                GLib.source_remove(this._hoverCloseId);
                this._hoverCloseId = 0;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        this.menu.actor.connect('leave-event', () => {
            this._menuHovered = false;
            this._scheduleClose();
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _scheduleOpen() {
        if (this._hoverCloseId) {
            GLib.source_remove(this._hoverCloseId);
            this._hoverCloseId = 0;
        }
        if (this._hoverOpenId || this.menu.isOpen)
            return;
        this._hoverOpenId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
            this._hoverOpenId = 0;
            if (this._buttonHovered || this._menuHovered)
                this.menu.open();
            return GLib.SOURCE_REMOVE;
        });
    }

    _scheduleClose() {
        if (this._hoverOpenId) {
            GLib.source_remove(this._hoverOpenId);
            this._hoverOpenId = 0;
        }
        if (this._hoverCloseId)
            return;
        this._hoverCloseId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
            this._hoverCloseId = 0;
            if (!this._buttonHovered && !this._menuHovered)
                this.menu.close();
            return GLib.SOURCE_REMOVE;
        });
    }

    // ---- music (MPRIS over D-Bus) ----

    _watchNames() {
        this._ownerSub = Gio.DBus.session.signal_subscribe(
            'org.freedesktop.DBus',
            'org.freedesktop.DBus',
            'NameOwnerChanged',
            '/org/freedesktop/DBus',
            null,
            Gio.DBusSignalFlags.NONE,
            (_conn, _sender, _path, _iface, _signal, params) => {
                const [name] = params.deepUnpack();
                if (!name.startsWith(MPRIS_PREFIX))
                    return;
                this._watchPlayers();
            });

        this._watchPlayers();
    }

    _watchPlayers() {
        Gio.DBus.session.call(
            'org.freedesktop.DBus',
            '/org/freedesktop/DBus',
            'org.freedesktop.DBus',
            'ListNames',
            null,
            null,
            Gio.DBusCallFlags.NONE,
            -1,
            null,
            (connection, result) => {
                let names;
                try {
                    const reply = connection.call_finish(result);
                    names = reply.deepUnpack()[0];
                } catch (e) {
                    logError(e, 'Strip: could not list players');
                    return;
                }
                if (!Array.isArray(names))
                    return;

                const live = names.filter(n => n.startsWith(MPRIS_PREFIX));
                for (const name of live)
                    this._addPlayer(name);

                for (const name of [...this._players.keys()]) {
                    if (!live.includes(name))
                        this._removePlayer(name);
                }
            });
    }

    _addPlayer(busName) {
        if (this._players.has(busName))
            return;

        Gio.DBusProxy.new_for_bus(
            Gio.BusType.SESSION,
            Gio.DBusProxyFlags.NONE,
            null,
            busName,
            MPRIS_PATH,
            MPRIS_IFACE,
            null,
            (source, result) => {
                let proxy;
                try {
                    proxy = Gio.DBusProxy.new_for_bus_finish(result);
                } catch (e) {
                    return;
                }
                if (this._players.has(busName))
                    return;
                proxy.connect('g-properties-changed', () => this._refreshMusic());
                this._players.set(busName, proxy);
                this._refreshMusic();
            });
    }

    _removePlayer(busName) {
        const proxy = this._players.get(busName);
        if (proxy)
            this._players.delete(busName);
        if (this._activeBus === busName)
            this._activeBus = null;
        this._refreshMusic();
    }

    _pickActive() {
        let anyPlayer = null;
        for (const [busName, proxy] of this._players) {
            if (!anyPlayer)
                anyPlayer = busName;
            const status = proxy.get_cached_property('PlaybackStatus');
            if (status && status.unpack() === 'Playing')
                return busName;
        }
        if (this._activeBus && this._players.has(this._activeBus))
            return this._activeBus;
        return anyPlayer;
    }

    _activeProxy() {
        return this._activeBus ? this._players.get(this._activeBus) : null;
    }

    _readTrack(proxy) {
        const out = {title: '', artist: '', status: 'Stopped'};
        if (!proxy)
            return out;

        const status = proxy.get_cached_property('PlaybackStatus');
        if (status)
            out.status = status.unpack();

        const meta = proxy.get_cached_property('Metadata');
        if (meta) {
            const raw = meta.deepUnpack();
            if (raw['xesam:title'])
                out.title = String(raw['xesam:title']);
            const artist = raw['xesam:artist'];
            if (Array.isArray(artist))
                out.artist = artist.join(', ');
            else if (artist)
                out.artist = String(artist);
        }
        return out;
    }

    _refreshMusic() {
        this._activeBus = this._pickActive();
        const proxy = this._activeProxy();
        const track = this._readTrack(proxy);

        if (proxy && track.title) {
            this._titleLabel.text = track.title;
            this._artistLabel.text = track.artist || 'Unknown artist';
            this._playButton.label = track.status === 'Playing' ? '⏸' : '▶';
        } else {
            this._titleLabel.text = 'Nothing playing';
            this._artistLabel.text = 'Open Spotify or a browser player.';
            this._playButton.label = '▶';
        }
        this._tick();
    }

    _playPause() {
        const proxy = this._activeProxy();
        if (!proxy)
            return;
        proxy.call('PlayPause', null, Gio.DBusCallFlags.NONE, -1, null, null);
    }

    _next() {
        const proxy = this._activeProxy();
        if (!proxy)
            return;
        proxy.call('Next', null, Gio.DBusCallFlags.NONE, -1, null, null);
    }

    // ---- timer ----

    _toggleTimer() {
        if (this._timerRunning)
            this._stopTimer();
        else
            this._startTimer();
    }

    _startTimer() {
        this._timerRunning = true;
        this._timerEndUs = GLib.get_monotonic_time() + TIMER_SECONDS * GLib.USEC_PER_SEC;
        this._tick();
    }

    _stopTimer() {
        this._timerRunning = false;
        this._timerEndUs = 0;
        this._tick();
    }

    _timerLeft() {
        if (!this._timerRunning)
            return 0;
        const left = Math.round((this._timerEndUs - GLib.get_monotonic_time()) / GLib.USEC_PER_SEC);
        return left > 0 ? left : 0;
    }

    // ---- battery ----

    _watchBattery() {
        Gio.DBusProxy.new_for_bus(
            Gio.BusType.SYSTEM,
            Gio.DBusProxyFlags.NONE,
            null,
            'org.freedesktop.UPower',
            '/org/freedesktop/UPower/devices/DisplayDevice',
            'org.freedesktop.UPower.Device',
            null,
            (source, result) => {
                try {
                    this._batteryProxy = Gio.DBusProxy.new_for_bus_finish(result);
                } catch (e) {
                    this._batteryProxy = null;
                    this._batteryLabel.text = 'Battery: not found';
                    return;
                }
                this._batteryProxy.connect('g-properties-changed', () => this._updateBattery());
                this._updateBattery();
            });
    }

    _updateBattery() {
        if (!this._batteryProxy) {
            this._batteryLabel.text = 'Battery: not found';
            return;
        }
        const present = this._batteryProxy.get_cached_property('IsPresent');
        if (present && !present.unpack()) {
            this._batteryPct = null;
            this._batteryLabel.text = 'On mains power';
            this._warnLabel.visible = false;
            return;
        }

        const pctVar = this._batteryProxy.get_cached_property('Percentage');
        const stateVar = this._batteryProxy.get_cached_property('State');
        const pct = pctVar ? Math.round(pctVar.unpack()) : null;
        const state = stateVar ? stateVar.unpack() : 0;
        this._batteryPct = pct;
        this._batteryCharging = state === 1 || state === 4;

        if (pct === null) {
            this._batteryLabel.text = 'Battery: unknown';
        } else if (state === 1) {
            this._batteryLabel.text = `Battery ${pct}% · charging`;
        } else if (state === 4) {
            this._batteryLabel.text = `Battery ${pct}% · full`;
        } else if (state === 2) {
            this._batteryLabel.text = `Battery ${pct}% · on battery`;
        } else {
            this._batteryLabel.text = `Battery ${pct}%`;
        }

        const low = pct !== null && pct < BATTERY_LOW && state === 2;
        this._warnLabel.visible = low;
        this._warnLabel.text = low ? `Low battery: ${pct}%. Plug in the charger.` : '';

        if (low && !this._lowWarned) {
            this._lowWarned = true;
            Main.notify('Strip — battery low', `Battery is at ${pct}% and the laptop is not charging.`);
        } else if (!low) {
            this._lowWarned = false;
        }
        this._tick();
    }

    // ---- one second tick ----

    _tick() {
        const now = GLib.DateTime.new_now_local();
        const clock = now.format('%H:%M');
        const date = now.format('%A %-d %B');

        this._clockLabel.text = clock;
        this._dateLabel.text = date;

        let left = this._timerLeft();
        if (this._timerRunning && left <= 0) {
            this._timerRunning = false;
            this._timerEndUs = 0;
            left = 0;
            Main.notify('Strip — timer done', 'Your 20 minutes are over.');
        }

        this._timerButton.label = this._timerRunning ? `Stop ${formatSeconds(left)}` : 'Timer 20 min';

        const parts = [];
        const proxy = this._activeProxy();
        const track = this._readTrack(proxy);
        if (proxy && track.title) {
            const mark = track.status === 'Playing' ? '▶' : '⏸';
            let line = `${track.title}${track.artist ? ` — ${track.artist}` : ''}`;
            if (line.length > 42)
                line = `${line.slice(0, 41).trimEnd()}…`;
            parts.push(`${mark} ${line}`);
        } else {
            parts.push('♪ Nothing playing');
        }
        if (this._timerRunning)
            parts.push(`⏱ ${formatSeconds(left)}`);
        if (this._batteryPct !== null)
            parts.push(`${this._batteryPct}%`);

        this._label.text = parts.join('  ·  ');
    }

    destroy() {
        if (this._tickSource) {
            GLib.source_remove(this._tickSource);
            this._tickSource = 0;
        }
        if (this._hoverOpenId) {
            GLib.source_remove(this._hoverOpenId);
            this._hoverOpenId = 0;
        }
        if (this._hoverCloseId) {
            GLib.source_remove(this._hoverCloseId);
            this._hoverCloseId = 0;
        }
        if (this._ownerSub) {
            Gio.DBus.session.signal_unsubscribe(this._ownerSub);
            this._ownerSub = 0;
        }
        this._players.clear();
        this._batteryProxy = null;
        super.destroy();
    }
});

export default class StripExtension extends Extension {
    enable() {
        this._indicator = new StripButton();
        Main.panel.addToStatusArea('strip', this._indicator, 1, 'left');
    }

    disable() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
