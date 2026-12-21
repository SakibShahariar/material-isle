// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: every top bar item as a real notch, drawn the way the
// island's shader draws its own -- a silhouette with concave ears at the
// screen edge -- but with Cairo on one layer behind the panel, since St's CSS
// has no concave corners. The items' own backgrounds are made transparent by
// notch-bar.css (loaded while this is on), so only this silhouette shows.

import Cairo from 'cairo';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {uiScale} from './compat.js';
import {live, onPaletteChanged} from './palette.js';

/** Ear radius and bottom corner radius, in CSS px (the island's corner is 16). */
const EAR = 7;
const BOTTOM = 16;
/** A spacer keeps the island's room and draws nothing; items narrower than this are not drawn. */
const SKIP_NAMES = ['isleCentreSpacer'];
const LEAST_WIDTH = 8;

export class BarNotch {
    /** `extension` gives the directory of notch-bar.css. */
    constructor(settings, extension) {
        this._settings = settings;
        this._extension = extension;
        this._area = new St.DrawingArea({style_class: 'isle-bar-notch', reactive: false, visible: false});
        this._area.connect('repaint', () => this._paint());
        Main.layoutManager.uiGroup.insert_child_below(this._area, Main.layoutManager.panelBox);

        /** child -> its allocation signal id, so a moved or resized item redraws. */
        this._watched = new Map();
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
        this._laterId = 0;
        this._styleLoaded = false;
        watch(settings, 'changed::notch-top-bar', () => this._sync());
        this._sync();
    }

    /** Watches an item for moves, and asks for a redraw. */
    _watch(child) {
        if (this._watched.has(child))
            return;
        this._watched.set(child, child.connect('notify::allocation', () => this._queue()));
        this._queue();
    }

    _unwatch(child) {
        const id = this._watched.get(child);
        if (id) {
            child.disconnect(id);
            this._watched.delete(child);
        }
        this._queue();
    }

    /** Turns the silhouette and the items' transparent style on or off with the setting. */
    _sync() {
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

    /** One redraw per idle, however many items moved. */
    _queue() {
        if (this._laterId)
            return;
        this._laterId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._laterId = 0;
            this._syncPlace();
            return GLib.SOURCE_REMOVE;
        });
    }

    _syncPlace() {
        // Shown only with the setting on and the bar itself on screen (Hide the top bar takes it away).
        this._area.visible = this._settings.get_boolean('notch-top-bar') && Main.layoutManager.panelBox.mapped;
        if (!this._area.visible)
            return;
        const box = Main.layoutManager.panelBox;
        const [x, y] = box.get_transformed_position();
        this._area.set_position(Math.round(x), Math.round(y));
        this._area.set_size(Math.round(box.width), Math.round(box.height));
        this._area.queue_repaint();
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

    /** One notch outline: flat top, ears at it, rounded bottom corners. */
    _path(cr, x, y, width, height, ear, round) {
        const right = x + width, bottom = y + height;
        cr.newSubPath();
        cr.moveTo(x - ear, y);
        cr.lineTo(right + ear, y);
        cr.arc(right, y, ear, 0, Math.PI / 2);
        cr.lineTo(right, bottom - round);
        cr.arc(right - round, bottom - round, round, 0, Math.PI / 2);
        cr.lineTo(x + round, bottom);
        cr.arc(x + round, bottom - round, round, Math.PI / 2, Math.PI);
        cr.lineTo(x, y + ear);
        cr.arc(x, y, ear, Math.PI / 2, Math.PI);
        cr.closePath();
    }

    _paint() {
        const cr = this._area.get_context();
        const [width, height] = this._area.get_surface_size();
        if (width > 0 && height > 0) {
            // Nothing drawn last time stays.
            cr.setOperator(Cairo.Operator.CLEAR);
            cr.paint();
            cr.setOperator(Cairo.Operator.OVER);
            const scale = uiScale();
            const [areaX, areaY] = this._area.get_transformed_position();
            const rgb = hex => [0, 2, 4].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
            const [fr, fg, fb] = rgb(live?.surfaceContainer ?? '1c110d');
            const [pr, pg, pb] = rgb(live?.primary ?? 'ffb59e');
            for (const item of this._items()) {
                const [x, y] = item.get_transformed_position();
                const [itemWidth, itemHeight] = item.get_transformed_size();
                const left = Math.round(x - areaX), top = Math.round(y - areaY);
                if (top > height || left > width || left + itemWidth < 0)
                    continue;
                const ear = Math.min(EAR * scale, itemWidth / 4, itemHeight / 2);
                const round = Math.min(BOTTOM * scale, itemWidth / 2, itemHeight / 2);
                // Each item on its own: the path is restored after it, so earlier ones are not painted
                // again (with alpha, twice would be darker).
                cr.save();
                this._path(cr, left, top, itemWidth, itemHeight, ear, round);
                cr.setSourceRGBA(fr, fg, fb, 0.92);
                cr.fillPreserve();
                cr.setSourceRGBA(pr, pg, pb, 0.32);
                cr.setLineWidth(scale);
                cr.stroke();
                cr.restore();
            }
        }
        cr.$dispose();
    }

    destroy() {
        if (this._laterId)
            GLib.source_remove(this._laterId);
        this._laterId = 0;
        for (const [source, id] of this._signals)
            source.disconnect(id);
        this._signals = [];
        for (const [child, id] of this._watched)
            child.disconnect(id);
        this._watched.clear();
        this._offPalette?.();
        this._offPalette = null;
        const theme = St.ThemeContext.get_for_stage(global.stage)?.get_theme();
        if (this._styleLoaded && theme) {
            theme.unload_stylesheet(this._extension.dir.get_child('notch-bar.css'));
            this._styleLoaded = false;
        }
        Main.layoutManager.uiGroup.remove_child(this._area);
        this._area.destroy();
        this._area = null;
    }
}
