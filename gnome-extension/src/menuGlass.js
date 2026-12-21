// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 zickrian
// Material Isle fork: adapted from upstream Isle 1.9.0 (src/menuGlass.js).

import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {GlassBackdrop} from './glass.js';
import {glassHost, glassRect} from './menuGlassRules.js';
import * as Theme from './theme.js';

// The native menu keeps its grid, navigation, overlay and source actor. Draw
// Isle's own GlassBackdrop under it only for the lifetime of the popup.
// Upstream re-placed it from a GLib idle; this shell's frame-driven loop may
// never reach an idle (found while building the notch bar), so it is placed
// before the next redraw instead, as the island places its own glow.
export class MenuGlass {
    /** `name`: what the menu is named while skinned, for the stylesheet. */
    constructor(menu, settings, name = 'isleQuickMenu') {
        this._menu = menu;
        this._settings = settings;
        this._name = name;
        this._pointer = menu._boxPointer;
        this._closed = menu.connect('menu-closed', () => this.hide());
        this._signals = [];
    }

    show() {
        if (this._active)
            return;
        this._active = true;
        const {actor, box} = this._menu;
        this._previousName = actor.name;
        actor.name = this._name;
        const signal = (obj, key, callback) => this._signals.push([obj, obj.connect(key, callback)]);
        for (const node of [this._pointer, this._pointer.bin, box])
            for (const change of ['allocation', 'x', 'y', 'mapped'])
                signal(node, `notify::${change}`, () => this._queue());
        for (const key of ['glass-tint', 'island-theme'])
            signal(this._settings, `changed::${key}`, () => this._queue());
        this._queue();
    }

    /** Places the glass once, just before the next redraw. */
    _queue() {
        if (this._queued)
            return;
        this._queued = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._queued = 0;
            if (this._active)
                this._place();
            return false;
        });
    }

    _place() {
        const {actor, box} = this._menu;
        const pointer = this._pointer;
        const tone = Theme.blur();
        if (!tone) {
            this._clear();
            return;
        }
        const rect = glassRect(pointer.get_allocation_box(), pointer.bin.get_allocation_box(),
            box.get_allocation_box());
        if (!rect || !box.mapped)
            return;
        const {x, y, width, height} = rect;
        if (!this._glass) {
            this._glass = new GlassBackdrop();
            this._host = glassHost(pointer, actor);
            this._host.insert_child_below(this._glass, pointer);
            this._bindings = ['opacity', 'translation-y', 'translation-x', 'scale-x', 'scale-y', 'pivot-point']
                .map(name => pointer.bind_property(name, this._glass, name, GObject.BindingFlags.SYNC_CREATE));
            box.add_style_class_name('isle-menu-glass');
        }
        if (this._glass._tone !== tone)
            this._glass.look = tone;
        const [ax, ay] = this._host.get_transformed_position();
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const radius = box.get_theme_node().get_border_radius(St.Corner.TOPLEFT);
        this._glass.set_position(x, y);
        this._glass.place({stageX: ax + x, stageY: ay + y, width, height, left: 0,
            right: width, radius, crown: radius, reach: 4 * scale, open: 1});
    }

    _clear() {
        if (!this._glass)
            return;
        this._menu.box.remove_style_class_name('isle-menu-glass');
        this._bindings.forEach(binding => binding.unbind());
        this._glass.look = null;
        this._glass.destroy();
        this._glass = null;
    }

    hide() {
        if (!this._active)
            return;
        this._active = false;
        this._signals.splice(0).forEach(([obj, id]) => obj.disconnect(id));
        if (this._queued)
            global.compositor.get_laters().remove(this._queued);
        this._queued = 0;
        this._clear();
        if (this._menu.actor.name === this._name)
            this._menu.actor.name = this._previousName;
    }

    destroy() {
        this.hide();
        this._menu.disconnect(this._closed);
    }
}
