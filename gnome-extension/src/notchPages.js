// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: the Isle pages a bar notch can hold (see notchContent.js).
// Each is a regular Isle `Page`, so it has the island's lifecycle (setActive,
// later, markCold) and look; the notch shell knows none of their internals.
//
// Their state is never a copy: the accessibility and dwell toggles read and
// write the same GSettings keys GNOME's own indicators bind to, and the input
// source rows activate GNOME's own menu items, so every action stays GNOME's.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {VERTICAL, px} from './compat.js';
import {A11Y_ITEMS, DWELL_ITEM, a11yOn, a11ySet, activeSourceLabel, groupedItems, inputSourceLabel, scrollTarget} from './notchItemRules.js';
import {live, onPaletteChanged} from './palette.js';
import {Page} from './pages/page.js';
import {label} from './widgets.js';

const KNOB_TRAVEL = 12;
const KNOB_MS = 150;

/** A row of `text` and a switch, the whole row pressed to flip it (as Isle's timer
 * switches are): the switch is painted from the live palette, no stylesheet state. */
const SwitchRow = GObject.registerClass({GTypeName: 'MaterialIsleNotchSwitchRow'},
class SwitchRow extends St.Button {
    /** `switch` false for a row that runs an action (a source to switch to) rather than
     * setting a value: no switch then, just the label. */
    _init(text, {switch: withSwitch = true} = {}) {
        super._init({
            style_class: 'isle-button isle-button-flat isle-notch-row',
            toggle_mode: true,
            can_focus: true,
            accessible_name: text,
            x_expand: true,
        });
        const box = new St.BoxLayout({x_expand: true});
        box.add_child(label(text, 'isle-notch-row-label', {x_expand: true}));
        if (!withSwitch) {
            // An action, not a value: no toggle state for Space or the a11y layer
            // to report as one (the popup's own key navigation reaches it all the same).
            this.toggle_mode = false;
            this.add_child(box);
            return;
        }
        this._track = new St.Widget({
            style_class: 'isle-switch',
            layout_manager: new Clutter.BinLayout(),
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._knob = new St.Widget({
            style_class: 'isle-switch-knob',
            x_expand: true,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._track.add_child(this._knob);
        box.add_child(this._track);
        this.add_child(box);
        this.connect('notify::checked', () => this._sync());
        this._offPalette = onPaletteChanged(() => this._paint());
        this._sync();
    }

    /** The knob slides as the switch turns primary (straight there while out of sight). */
    _sync() {
        const x = this.checked ? px(KNOB_TRAVEL) : 0;
        if (this._knob.mapped)
            this._knob.ease({translation_x: x, duration: KNOB_MS, mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD});
        else
            this._knob.translation_x = x;
        this._paint();
    }

    _paint() {
        const primary = live?.primary;
        this._track.style = this.checked && primary ? `background-color: #${primary};` : '';
        this._knob.style = this.checked ? 'background-color: #ffffff;' : '';
    }

    destroy() {
        this._offPalette?.();
        this._offPalette = null;
        super.destroy();
    }
});

/** The base of a notch page: a vertical, scrollable list of rows. */
const NotchPage = GObject.registerClass({GTypeName: 'MaterialIsleNotchListPage',
    Signals: {'rows-changed': {}}},
class NotchPage extends Page {
    _init(daemon, {height}) {
        super._init(daemon, {
            height,
            style_class: 'isle-notch-page',
            layout_manager: new Clutter.BoxLayout(VERTICAL),
        });
        this._watches = [];
        this._rows = new St.BoxLayout({...VERTICAL, style_class: 'isle-notch-rows', x_expand: true});
        const scroll = new St.ScrollView({
            style_class: 'isle-notch-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.EXTERNAL,
            x_expand: true,
            y_expand: true,
        });
        scroll.set_child(this._rows);
        this.add_child(scroll);
        this.connect('destroy', () => {
            for (const [source, id] of this._watches) {
                try {
                    source.disconnect(id);
                } catch (e) {
                    // Already gone.
                }
            }
            this._watches = [];
        });
    }

    _watch(source, signal, callback) {
        this._watches.push([source, source.connect(signal, callback)]);
    }

    _clearRows() {
        for (const row of this._rows.get_children())
            row.destroy();
    }

    /** Adds `row` and returns it; keyboard focus on it scrolls it into sight. */
    _addRow(row) {
        row.connect('key-focus-in', () => this._reveal(row));
        this._rows.add_child(row);
        return row;
    }

    /** Scrolls `row` into the visible part of the list, as little as may be (see
     * `scrollTarget`), so Tab never leaves focus on a row out of sight. */
    _reveal(row) {
        const scroll = this._rows.get_parent()?.get_parent();
        const adjustment = scroll?.vadjustment;
        if (!adjustment)
            return;
        const [, rowY] = row.get_transformed_position();
        const [, viewY] = scroll.get_transformed_position();
        const [, rowHeight] = row.get_transformed_size();
        const target = scrollTarget({
            rowTop: rowY - viewY, rowBottom: rowY - viewY + rowHeight,
            viewTop: 0, viewHeight: scroll.height,
            value: adjustment.value, max: adjustment.upper - adjustment.page_size,
        });
        if (Math.abs(target - adjustment.value) >= 1)
            adjustment.ease(target, {duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    /** GNOME's own menu items as Isle action rows, each activating its item:
     * the action stays GNOME's, only the look is Isle's. Returns how many.
     */
    _mirrorMenuItems(menu, box) {
        let count = 0;
        for (const item of menu?.box?.get_children?.() ?? []) {
            const text = item.label?.text;
            if (!text || typeof item.activate !== 'function')
                continue;
            const row = new SwitchRow(text, {switch: false});
            row.connect('clicked', () => item.activate(Clutter.get_current_event()));
            box.add_child(row);
            count++;
        }
        return count;
    }
});

/** Settings → Accessibility content: the same keys GNOME's ATIndicator binds
 * (a11y.interface high-contrast, a11y.applications zoom/reader/keyboard,
 * interface text-scaling-factor, wm.preferences visual-bell, a11y.keyboard
 * sticky/slow/bounce/mouse keys), written the same way (large text resets the
 * factor instead of writing 1.0). Both ways: GNOME's own toggles and this page
 * change the same settings, and each follows the other. */
export const A11yNotchPage = GObject.registerClass({GTypeName: 'MaterialIsleA11yNotchPage'},
class A11yNotchPage extends NotchPage {
    _init(daemon, {height}) {
        super._init(daemon, {height});
        this.name = 'a11y-notch';
        // One heading per group (Seeing, Hearing, Typing, Pointing): a list of ten
        // alike rows reads as nothing in particular.
        const rows = groupedItems(A11Y_ITEMS).flatMap(({group, items}) =>
            [label(group, 'isle-notch-caption'), ...items]);
        for (const item of rows) {
            if (!item.key) {
                this._addRow(item);
                continue;
            }
            const settings = new Gio.Settings({schema_id: item.schema});
            const row = this._addRow(new SwitchRow(item.label));
            const get = {
                bool: key => settings.get_boolean(key),
                double: key => settings.get_double(key),
                reset: key => settings.reset(key),
            };
            const set = {
                bool: (key, value) => settings.set_boolean(key, value),
                double: (key, value) => settings.set_double(key, value),
                reset: key => settings.reset(key),
            };
            const sync = () => {
                const on = a11yOn(item, get);
                if (row.checked !== on)
                    row.checked = on;
            };
            sync();
            this._watch(settings, `changed::${item.key}`, sync);
            row.connect('clicked', () => a11ySet(item, set, row.checked));
        }
    }
});

/** Dwell Click content: its switch (GNOME's own key) and the click types,
 * activated through GNOME's menu items, which own the seat state. */
export const DwellNotchPage = GObject.registerClass({GTypeName: 'MaterialIsleDwellNotchPage'},
class DwellNotchPage extends NotchPage {
    _init(daemon, {height}) {
        super._init(daemon, {height});
        this.name = 'dwell-notch';
        const settings = new Gio.Settings({schema_id: DWELL_ITEM.schema});
        const row = this._addRow(new SwitchRow(DWELL_ITEM.label));
        const get = {bool: key => settings.get_boolean(key), double: () => 1, reset: key => settings.reset(key)};
        const set = {bool: (key, value) => settings.set_boolean(key, value), double: () => {},
            reset: key => settings.reset(key)};
        const sync = () => {
            const on = a11yOn(DWELL_ITEM, get);
            if (row.checked !== on)
                row.checked = on;
        };
        sync();
        this._watch(settings, `changed::${DWELL_ITEM.key}`, sync);
        row.connect('clicked', () => a11ySet(DWELL_ITEM, set, row.checked));
        this._mirror = new St.BoxLayout(VERTICAL);
        this.add_child(this._mirror);
    }

    /** The indicator's own menu items (the four click types), as Isle rows that
     * activate them: the seat state stays GNOME's. */
    onActivate() {
        for (const row of this._mirror.get_children())
            row.destroy();
        this._mirrorMenuItems(Main.panel.statusArea.dwellClick?.menu, this._mirror);
    }
});

/** Input Sources content: GNOME's own source list (its menu items), as Isle rows
 * that activate those items: switching stays IBus/Meta's, never reimplemented. */
export const KeyboardNotchPage = GObject.registerClass({GTypeName: 'MaterialIsleKeyboardNotchPage'},
class KeyboardNotchPage extends NotchPage {
    _init(daemon, {height}) {
        super._init(daemon, {height});
        this.name = 'keyboard-notch';
    }

    onActivate() {
        this._clearRows();
        // Which source is in use, as GNOME records it (most recently used first).
        // Only shown: switching stays GNOME's, through its own items below.
        const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.input-sources'});
        const current = activeSourceLabel(settings.get_value('sources').deepUnpack(),
            settings.get_value('mru-sources').deepUnpack());
        if (current)
            this._addRow(label(`In use: ${current}`, 'isle-notch-caption'));
        const menu = Main.panel.statusArea.keyboard?.menu;
        if (!this._mirrorMenuItems(menu, this._rows)) {
            for (const source of settings.get_value('sources').deepUnpack()) {
                const text = inputSourceLabel(source);
                if (text)
                    this._addRow(new SwitchRow(text, {switch: false}));
            }
        }
    }
});
