// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: every top bar item as a notch of its own, drawn with
// the island's own silhouette shader (ShapeFill, from island.js) on a layer
// behind the panel. Each item gets an actor as wide as itself plus an ear on
// each side; the shader's ears meet the screen edge exactly as the island's
// do. notch-bar.css makes the theme's capsules transparent while this is on
// (they would show under the notch otherwise).

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {uiScale} from './compat.js';
import {ShapeFill} from './island.js';
import {onPaletteChanged} from './palette.js';
import * as Theme from './theme.js';

/** Ear radius and bottom corner radius, in CSS px (the island's usual 16 px corner). The ear is
 * deep on purpose: a shallow one disappears against a dark wallpaper. */
const EAR = 14;
const BOTTOM = 16;
/** A spacer keeps the island's room and draws nothing; items narrower than this are not drawn. */
const SKIP_NAMES = ['isleCentreSpacer'];
const LEAST_WIDTH = 8;

export class BarNotches {
    /** `extension` gives the directory of notch-bar.css. */
    constructor(settings, extension) {
        this._settings = settings;
        this._extension = extension;
        this._container = new St.Widget({
            reactive: false,
            layout_manager: new Clutter.FixedLayout(),
        });
        Main.layoutManager.uiGroup.insert_child_below(this._container, Main.layoutManager.panelBox);
        /** item -> {actor, fill, itemId} */
        this._entries = new Map();
        /** [source, id] pairs to disconnect on destroy. */
        this._signals = [];
        const watch = (source, signal, callback) =>
            this._signals.push([source, source.connect(signal, callback)]);
        for (const box of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
            watch(box, 'notify::allocation', () => this._queue());
            watch(box, 'child-added', (_box, child) => this._watch(child));
            watch(box, 'child-removed', (_box, child) => this._unwatch(child));
            for (const child of box.get_children())
                this._watch(child);
        }
        watch(Main.panel, 'notify::height', () => this._queue());
        watch(Main.layoutManager.panelBox, 'notify::mapped', () => this._queue());
        this._offPalette = onPaletteChanged(() => this._queue());
        watch(settings, 'changed::notch-top-bar', () => this._syncStyle());
        this._laterId = 0;
        this._styleLoaded = false;
        this._syncStyle();
    }

    /** Watches an item for moves, and asks for a redraw. */
    _watch(child) {
        if (this._itemSignals?.has(child))
            return;
        this._itemSignals ??= new Map();
        this._itemSignals.set(child, child.connect('notify::allocation', () => this._queue()));
        this._queue();
    }

    _unwatch(child) {
        const id = this._itemSignals?.get(child);
        if (id) {
            child.disconnect(id);
            this._itemSignals.delete(child);
        }
        this._queue();
    }

    /** Loads or drops the static style that makes the panel's capsules transparent. */
    _syncStyle() {
        const on = this._settings.get_boolean('notch-top-bar');
        const theme = St.ThemeContext.get_for_stage(global.stage)?.get_theme();
        const css = this._extension.dir.get_child('notch-bar.css');
        if (on && !this._styleLoaded && theme) {
            try {
                this._styleLoaded = theme.load_stylesheet(css);
            } catch (e) {
                console.warn(`Material Isle: could not load the notch bar style: ${e.message}`);
            }
        } else if (!on && this._styleLoaded && theme) {
            theme.unload_stylesheet(css);
            this._styleLoaded = false;
        }
        this._queue();
    }

    /** One update per idle, however many items moved. */
    _queue() {
        if (this._laterId)
            return;
        this._laterId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._laterId = 0;
            this._sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** The items drawn: the panel boxes' shown children with room of their own. */
    _items() {
        const items = [];
        for (const container of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
            for (const child of container.get_children()) {
                if (!child.visible || child.opacity === 0 || SKIP_NAMES.includes(child.name))
                    continue;
                const [, width] = child.get_transformed_size();
                if (width >= LEAST_WIDTH)
                    items.push(child);
            }
        }
        return items;
    }

    _sync() {
        const on = this._settings.get_boolean('notch-top-bar') && Main.layoutManager.panelBox.mapped;
        this._container.visible = on;
        const shown = new Set(on ? this._items() : []);
        for (const [item, entry] of [...this._entries]) {
            if (shown.has(item))
                continue;
            entry.actor.destroy();
            this._entries.delete(item);
        }
        if (!on)
            return;
        const scale = uiScale();
        const ear = Math.round(EAR * scale);
        for (const item of shown) {
            let entry = this._entries.get(item);
            if (!entry) {
                const actor = new St.Widget({reactive: false});
                const fill = new ShapeFill();
                actor.add_effect(fill);
                this._container.add_child(actor);
                entry = {actor, fill};
                this._entries.set(item, entry);
            }
            const [x, y] = item.get_transformed_position();
            const [width, height] = item.get_transformed_size();
            if (width < LEAST_WIDTH || height < 2)
                continue;
            const actorWidth = Math.round(width) + 2 * ear;
            const actorHeight = Math.round(height);
            entry.actor.set_position(Math.round(x) - ear, Math.round(y));
            entry.actor.set_size(actorWidth, actorHeight);
            const edge = Theme.edge();
            const [er, eg, eb] = edge ? edge.color : [1, 1, 1];
            entry.fill.setUniforms({
                frame: [actorWidth, actorHeight, entry.actor.get_resource_scale() || 1, 0],
                body: [ear, ear + Math.round(width), 0, actorHeight],
                corner: [Math.min(BOTTOM * scale, actorHeight / 2), ear, 0, Math.round(4 * scale)],
                pill: [0, 0, 0, 0],
                fill: Theme.fill(),
                tint: [0, 0, 0, 0],
                style: 0,
                edge: [er, eg, eb, 1],
                edgeAlpha: edge ? [Math.max(edge.top, 0.45), Math.max(edge.bottom, 0.35)] : [0.45, 0.35],
                shine: -1,
            });
        }
    }

    destroy() {
        if (this._laterId)
            GLib.source_remove(this._laterId);
        this._laterId = 0;
        for (const [source, id] of this._signals)
            source.disconnect(id);
        this._signals = [];
        for (const [item, id] of this._itemSignals ?? [])
            item.disconnect(id);
        this._itemSignals?.clear();
        this._offPalette?.();
        this._offPalette = null;
        for (const {actor} of this._entries.values())
            actor.destroy();
        this._entries.clear();
        const theme = St.ThemeContext.get_for_stage(global.stage)?.get_theme();
        if (this._styleLoaded && theme) {
            theme.unload_stylesheet(this._extension.dir.get_child('notch-bar.css'));
            this._styleLoaded = false;
        }
        Main.layoutManager.uiGroup.remove_child(this._container);
        this._container.destroy();
        this._container = null;
    }
}
