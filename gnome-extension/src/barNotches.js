// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: every individual top bar item (the floating-capsule
// arrangement: each item separate, in its own place) as a notch of its own,
// built on the island's own architecture — the ShapeFill silhouette shader
// from island.js, the Spring/SpringDriver pair from spring.js retuned by
// motionStyles.js, and Theme's fill/edge, exactly as Island.morph() and
// Island._syncShape() drive the centre island. This file is only the adapter
// between GNOME's panel actors and that architecture; the decisions (which
// items, what opens them, the rectangles) live in notchItemRules.js.
//
// Interaction is derived, never invented: a panel button already opens its
// menu on click (PanelMenu.Button's gesture), Activities toggles the
// overview, a plain button does its own action. barNotches adds no click
// handling of its own and stops no event — it watches each item's own open
// state (menu 'open-state-changed', overview 'showing'/'hiding', a plain
// button's 'clicked' pulse) and springs the notch between the closed and
// open rectangles. GNOME's menu manager keeps one menu open at a time, so
// opening another item collapses the previous notch through GNOME itself.
//
// The theme's capsule paint is cleared per actor with an inline style (the
// way TopBar sets the panel's colour in shell.js) while this is on and the
// actor's previous inline style restored when it goes off; no stylesheet.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {px} from './compat.js';
import {ShapeFill} from './island.js';
import {motionStyle} from './motionStyles.js';
import {MenuGlass} from './menuGlass.js';
import {IslePageContent, NativeMenuContent} from './notchContent.js';
import {
    bodyRadius, canQueue, clampRect, contentKind, earFor, fillFactor, isCapsuleActor, isItemOpen, itemKind,
    lerpColor, openRect, pulseRect, shapeBounds,
} from './notchItemRules.js';
import {A11yNotchPage, DwellNotchPage, KeyboardNotchPage} from './notchPages.js';
import {live, onPaletteChanged} from './palette.js';
import {Spring, SpringDriver} from './spring.js';
import * as Theme from './theme.js';

/** Ear radius and bottom corner radius, in CSS px (the island's usual 16 px corner). The ear is
 * deep on purpose: a shallow one disappears against a dark wallpaper. */
const EAR = 14;
const BOTTOM = 16;
/** Room round an open menu, in CSS px, so the notch cradles its content. */
const OPEN_PAD = 10;
/** While a notch springs, its actor keeps this much room past both ends (island.js's slack). */
const ROOM_SLACK = 16;
/** How long a content-less item's pulse holds before settling closed, in ms. */
const PULSE_MS = 500;
/** A spacer keeps the island's room and draws nothing; items narrower than this are not drawn. */
const SKIP_NAMES = ['isleCentreSpacer'];
const LEAST_WIDTH = 8;

export class BarNotches {
    constructor(settings, skip = [], daemon = null) {
        this._settings = settings;
        this._daemon = daemon;
        /** Actors whose items are not notched: the centre island, which Isle draws itself. */
        this._skip = skip.filter(Boolean);
        this._container = new St.Widget({
            reactive: false,
            layout_manager: new Clutter.FixedLayout(),
        });
        Main.layoutManager.uiGroup.insert_child_below(this._container, Main.layoutManager.panelBox);
        /** item -> entry (see `_makeEntry`) */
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
        watch(settings, 'changed::notch-top-bar', () => this._queue());
        // The island retunes its springs live when the animation style changes; so do these.
        watch(settings, 'changed::animation-style', () => {
            const style = motionStyle(this._settings);
            for (const entry of this._entries.values()) {
                entry.left.config = style.size;
                entry.right.config = style.size;
                entry.bottom.config = style.size;
                entry.glow.config = style.gentle;
            }
        });
        this._laterId = 0;
        this._queue();
    }

    /** Watches an item for moves, and asks for a redraw. It also watches the properties
     * that take an item in and out of the bar without moving it (an indicator shown or
     * hidden by its own state): those change whether it is drawn at all. */
    _watch(child) {
        if (this._itemSignals?.has(child))
            return;
        this._itemSignals ??= new Map();
        this._itemSignals.set(child, ['notify::allocation', 'notify::visible', 'notify::mapped', 'notify::opacity']
            .map(signal => [signal, child.connect(signal, () => this._queue())]));
        this._queue();
    }

    _unwatch(child) {
        for (const [, id] of this._itemSignals?.get(child) ?? []) {
            try {
                child.disconnect(id);
            } catch (e) {
                // The item is already gone.
            }
        }
        this._itemSignals?.delete(child);
        this._queue();
    }

    /** One update before the next redraw, however many items moved or opened: the
     * island's own way of deferring work to a frame (island.js `_queueGlow`), rather
     * than a GLib idle, which this shell's frame-driven loop may never reach. */
    _queue() {
        if (!canQueue({laterId: this._laterId, destroyed: this._destroyed}))
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            if (this._destroyed)
                return false;
            try {
                this._sync();
            } catch (e) {
                console.error(`Material Isle: notch bar update failed: ${e.message}\n${e.stack}`);
            }
            return false;
        });
    }

    /** The items drawn: the panel boxes' shown children with room of their own. */
    _items() {
        const items = [];
        for (const container of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
            for (const child of container.get_children()) {
                if (!child.visible || child.opacity === 0 || SKIP_NAMES.includes(child.name))
                    continue;
                if (this._skip.some(actor => child === actor || child.contains(actor)))
                    continue;
                const [, width] = child.get_transformed_size();
                if (width >= LEAST_WIDTH)
                    items.push(child);
            }
        }
        return items;
    }

    /** An item's panel button: itself when it is one, else its first panel-button descendant
     * (a ButtonBox's container wraps the button, third-party items wrap theirs alike). */
    _findButton(item) {
        const queue = [item];
        while (queue.length) {
            const actor = queue.shift();
            if (actor.has_style_class_name?.('panel-button'))
                return actor;
            queue.push(...(actor.get_children?.() ?? []));
        }
        return item;
    }

    /** An item's real menu, if it has one: a PopupDummyMenu's actor is the button itself and
     * it never opens, so only a menu with an actor of its own counts. */
    _findMenu(item, button) {
        for (const actor of [button, item]) {
            const menu = actor?.menu;
            if (menu?.actor && menu.actor !== button)
                return menu;
        }
        return null;
    }

    _isActivities(button) {
        return button === Main.panel.statusArea?.activities || button.name === 'panelActivities';
    }

    _makeEntry(item, button) {
        const actor = new St.Widget({reactive: false});
        const fill = new ShapeFill();
        actor.add_effect(fill);
        this._container.add_child(actor);
        const style = motionStyle(this._settings);
        const [x, y] = button.get_transformed_position();
        const [width, height] = button.get_transformed_size();
        const bottom = y + height;
        const entry = {
            item,
            button,
            content: null,
            kind: 'plain',
            actor,
            fill,
            /** actor -> its inline style before the capsule paint was cleared. */
            cleared: new Map(),
            /** [source, id] watches this entry alone owns (menu, overview, hover, click). */
            watches: [],
            left: new Spring(x, style.size),
            right: new Spring(x + width, style.size),
            bottom: new Spring(bottom, style.size),
            glow: new Spring(0, style.gentle),
            closed: null,
            open: false,
            hover: false,
            pulse: false,
            pulseId: 0,
            waitTries: 0,
            waitLater: 0,
            driver: null,
            boundButton: null,
        };
        entry.driver = new SpringDriver(actor, [entry.left, entry.right, entry.bottom, entry.glow],
            () => this._syncShape(entry));
        this._bindButton(entry, button);
        this._place(entry);
        this._syncShape(entry);
        this._entries.set(item, entry);
        return entry;
    }

    /** Watches the signals that report this button's own state: its menu being replaced
     * ('menu-set'), the overview for Activities, and hover/click for the fill and pulse.
     * Observation only: nothing is stopped, and no click is handled here. */
    _bindButton(entry, button) {
        if (entry.boundButton === button)
            return;
        if (entry.boundButton) {
            entry.watches = entry.watches.filter(([source, id]) => {
                if (source !== entry.boundButton)
                    return true;
                try {
                    source.disconnect(id);
                } catch (e) {
                    // The old button is already gone.
                }
                return false;
            });
        }
        entry.boundButton = button;
        entry.button = button;
        const watch = (source, signal, callback) => {
            try {
                entry.watches.push([source, source.connect(signal, callback)]);
            } catch (e) {
                // This actor has no such signal (a plain widget with no 'clicked'): skip it.
            }
        };
        watch(button, 'menu-set', () => this._queue());
        watch(button, 'enter-event', () => {
            entry.hover = true;
            entry.glow.setTarget(fillFactor({open: entry.open, hover: true}),
                motionStyle(this._settings).gentle);
            entry.driver.start();
            return Clutter.EVENT_PROPAGATE;
        });
        watch(button, 'leave-event', () => {
            entry.hover = false;
            entry.glow.setTarget(fillFactor({open: entry.open, hover: false}),
                motionStyle(this._settings).gentle);
            entry.driver.start();
            return Clutter.EVENT_PROPAGATE;
        });
        watch(button, 'clicked', () => this._pulse(entry));
        if (this._isActivities(button)) {
            entry._overviewOpen = !!Main.overview.visible;
            watch(Main.overview, 'showing', () => {
                entry._overviewOpen = true;
                this._queue();
            });
            watch(Main.overview, 'hiding', () => {
                entry._overviewOpen = false;
                this._queue();
            });
        }
    }

    /** A content-less item was clicked and did its own action: pulse its notch open, then
     * settle it closed. One pulse at a time, like one menu at a time. */
    _pulse(entry) {
        for (const other of this._entries.values()) {
            if (other !== entry && other.pulse) {
                other.pulse = false;
                if (other.pulseId)
                    GLib.source_remove(other.pulseId);
                other.pulseId = 0;
            }
        }
        entry.pulse = true;
        if (entry.pulseId)
            GLib.source_remove(entry.pulseId);
        entry.pulseId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PULSE_MS, () => {
            entry.pulseId = 0;
            entry.pulse = false;
            this._queue();
            return GLib.SOURCE_REMOVE;
        });
        this._queue();
    }

    /** (Re)binds the entry to the item's current menu, when it has been replaced. */
    /** What the entry's notch holds: GNOME's menu as it is, or an Isle page for the
     * items the rules give custom content, replacing the menu's own presentation while
     * the menu stays its driver (notchContent.js). Replaced only when the menu is. */
    _bindContent(entry, menu) {
        if (entry.content && entry.content.menu === menu)
            return;
        if (entry.content) {
            entry.content.destroy();
            entry.content = null;
        }
        entry.glass?.destroy();
        entry.glass = null;
        if (!menu)
            return;
        const page = contentKind(this._roleOf(entry.item)) === 'isle-page' ? this._pageFor(this._roleOf(entry.item)) : null;
        entry.content = page
            ? new IslePageContent(menu, page, () => this._queue())
            : new NativeMenuContent(menu, () => this._queue());
        // The popup's Isle glass under it, while it is open (upstream 1.9.0's
        // MenuGlass, adapted): only what is behind changes, the menu stays GNOME's.
        entry.glass = new MenuGlass(menu, this._settings);
    }

    /** The GNOME role an item is registered under (Main.panel.statusArea), or null
     * for a third-party item: from the panel's own structure, never a name list. */
    _roleOf(item) {
        for (const [role, indicator] of Object.entries(Main.panel.statusArea ?? {})) {
            const container = indicator?.container;
            if (container && (container === item || item.contains(container)))
                return role;
        }
        return null;
    }

    /** The Isle page for a role, as a regular Isle Page (notchPages.js); null when
     * that role's content is not built yet. */
    _pageFor(role) {
        // CSS px: tall enough for the longest list, short enough to stay on screen.
        const height = 360;
        const make = {
            a11y: () => new A11yNotchPage(this._daemon, {height}),
            dwellClick: () => new DwellNotchPage(this._daemon, {height}),
            keyboard: () => new KeyboardNotchPage(this._daemon, {height}),
        }[role];
        return make ? make() : null;
    }

    /** Clears the capsule paint of an item's buttons, remembering each one's inline style. */
    _clearCapsule(item, entry) {
        const visit = actor => {
            if (isCapsuleActor(actor.get_style_class_name?.() ?? '') && !entry.cleared.has(actor)) {
                const before = actor.get_style?.() ?? null;
                entry.cleared.set(actor, before);
                actor.set_style(before
                    ? `${before} background-color: transparent; border: none; box-shadow: none;`
                    : 'background-color: transparent; border: none; box-shadow: none;');
            }
            for (const child of actor.get_children?.() ?? [])
                visit(child);
        };
        visit(item);
    }

    /** Puts each cleared actor's own inline style back, as it was before. */
    _restore(entry) {
        for (const [actor, before] of entry.cleared) {
            try {
                actor.set_style(before);
            } catch (e) {
                // The actor is gone (its item was removed): nothing to give back.
            }
        }
        entry.cleared.clear();
    }

    _disposeEntry(item, entry) {
        // First, so nothing can reach it again even if a step below fails.
        this._entries.delete(item);
        entry.disposed = true;
        if (entry.waitLater)
            global.compositor.get_laters().remove(entry.waitLater);
        entry.waitLater = 0;
        this._restore(entry);
        if (entry.pulseId)
            GLib.source_remove(entry.pulseId);
        entry.pulseId = 0;
        for (const [source, id] of entry.watches) {
            try {
                source.disconnect(id);
            } catch (e) {
                // The source is already gone.
            }
        }
        entry.watches = [];
        try {
            entry.content?.destroy();
            entry.glass?.destroy();
        } catch (e) {
            console.error(`Material Isle: could not free a notch's content: ${e.message}`);
        }
        entry.content = null;
        entry.glass = null;
        // A frame already queued must find nothing to draw (entry.disposed is set above).
        try {
            entry.driver?.destroy();
            entry.actor.destroy();
        } catch (e) {
            console.error(`Material Isle: could not free a notch: ${e.message}`);
        }
        entry.driver = null;
    }

    /** The live primary as the open fill, or null before a palette arrives. */
    _primaryFill() {
        const hex = live?.primary;
        if (!hex)
            return null;
        const v = hex.startsWith('#') ? hex.slice(1) : hex;
        return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255).concat(0.97);
    }

    /** Asks for another sync just before the next frame, while a just-opened menu's
     * geometry is not there yet: the island's own way of waiting on a frame (see
     * island.js `_queueGlow`), capped so an opening that never resolves costs little. */
    _waitForMenu(entry) {
        if (entry.waitLater || entry.waitTries >= 30)
            return;
        entry.waitTries++;
        entry.waitLater = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            entry.waitLater = 0;
            this._queue();
            return false;
        });
    }

    /** Retargets an entry's springs to where its item's state says it belongs: the item
     * alone shut, its item and content open. */
    _retarget(entry) {
        const button = entry.button;
        const [x, y] = button.get_transformed_position();
        const [width, height] = button.get_transformed_size();
        // An item not laid out (hidden inside its box) has nothing to draw; its
        // place may also be missing then, and a spring fed NaN never recovers.
        if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0)
            return;
        entry.closed = {left: x, top: y, right: x + width, bottom: y + height};
        entry.kind = itemKind({
            isActivities: this._isActivities(button),
            hasRealMenu: !!entry.content?.menu,
        });
        const open = isItemOpen(entry.kind, {
            menuOpen: !!entry.content?.open,
            overviewOpen: !!entry._overviewOpen,
            pulseOpen: entry.pulse,
        });
        entry.open = open;
        if (open)
            entry.glass?.show();
        else
            entry.glass?.hide();
        let target = entry.closed;
        if (open && entry.kind === 'menu' && entry.content) {
            entry.content.setTop(entry.closed.top);
            entry.content.setActive(open);
            // The content's own rect (a menu's box, an Isle page in it): null until
            // it is placed, a frame or two after 'open-state-changed'.
            const rect = entry.content.rect;
            if (rect) {
                // Within the display: an edge popup must not cut the notch's ear.
                target = clampRect(openRect(entry.closed, rect, px(OPEN_PAD)),
                    Main.layoutManager.primaryMonitor);
                entry.waitTries = 0;
            } else {
                this._waitForMenu(entry);
            }
        } else if (open && entry.kind === 'plain') {
            target = pulseRect(entry.closed);
        }
        entry.left.setTarget(Math.round(target.left));
        entry.right.setTarget(Math.round(target.right));
        entry.bottom.setTarget(Math.round(target.bottom));
        entry.glow.setTarget(fillFactor({open, hover: entry.hover}),
            motionStyle(this._settings).gentle);
        // A spring once fed a bad value stays NaN: put it back on its target.
        for (const spring of [entry.left, entry.right, entry.bottom, entry.glow]) {
            if (!Number.isFinite(spring.value) || !Number.isFinite(spring.velocity))
                spring.reset(spring.target);
        }
        if (!St.Settings.get().enable_animations) {
            for (const spring of [entry.left, entry.right, entry.bottom, entry.glow])
                spring.reset(spring.target);
        }
        // The actor covers the whole travel of this change, placed before it starts.
        this._place(entry);
        const moving = [entry.left, entry.right, entry.bottom, entry.glow].some(s => !s.settled);
        if (moving)
            entry.driver.start();
        else
            this._syncShape(entry);
    }

    /** Sizes the entry's shader actor once per target change, to cover the whole travel:
     * from where the springs are to where they go, with an ear each side and some slack
     * (island.js's room while moving). Every frame of the travel stays inside it, so the
     * actor's size never churns while it animates. */
    _place(entry) {
        if (entry.disposed || !entry.closed)
            return;
        const topY = entry.topY ?? 0;
        // The shader's shoulder is one value for both sides: the narrower side decides.
        const ear = entry.ear ?? Math.round(px(EAR));
        const current = {left: entry.left.value, right: entry.right.value, bottom: entry.bottom.value};
        const target = {left: entry.left.target, right: entry.right.target, bottom: entry.bottom.target};
        if (![current.left, current.right, current.bottom, target.left, target.right, target.bottom].every(Number.isFinite))
            return;
        const bounds = shapeBounds(current, target, ear, Math.round(px(ROOM_SLACK)));
        const x = Math.floor(bounds.left);
        const width = Math.max(2, Math.ceil(bounds.right) - x);
        const height = Math.max(2, Math.ceil(bounds.bottom) - topY);
        entry.frame = {x, y: topY, width, height};
        entry.actor.set_position(x, topY);
        entry.actor.set_size(width, height);
        entry.actor.visible = true;
    }

    /** Draws the entry's notch for its springs as they are now, in the frame `_place`
     * gave it: only the shader's uniforms change from frame to frame, and each change
     * repaints it (shader.js). */
    _syncShape(entry) {
        if (entry.disposed || !entry.frame || !entry.closed)
            return;
        const {x, y, width, height} = entry.frame;
        const current = {left: entry.left.value, right: entry.right.value, bottom: entry.bottom.value};
        // Never hand the shader a value it cannot draw (see `_retarget`).
        if (![current.left, current.right, current.bottom].every(Number.isFinite))
            return;
        const edge = Theme.edge();
        const [er, eg, eb] = edge ? edge.color : [1, 1, 1];
        const primary = this._primaryFill();
        const fill = primary ? lerpColor(Theme.fill(), primary, entry.glow.value) : Theme.fill();
        entry.fill.setUniforms({
            frame: [width, height, entry.actor.get_resource_scale() || 1, 0],
            body: [current.left - x, current.right - x, entry.closed.top - y, current.bottom - y],
            corner: [bodyRadius(current.right - current.left, current.bottom - entry.closed.top,
                Math.round(px(BOTTOM))), entry.ear ?? Math.round(px(EAR)), 0, Math.round(px(4))],
            pill: [0, 0, 0, 0],
            fill,
            tint: [0, 0, 0, 0],
            style: 0,
            edge: [er, eg, eb, 1],
            edgeAlpha: edge ? [Math.max(edge.top, 0.45), Math.max(edge.bottom, 0.35)] : [0.45, 0.35],
            shine: -1,
        });
    }

    _sync() {
        const on = this._settings.get_boolean('notch-top-bar') && Main.layoutManager.panelBox.mapped;
        this._container.visible = on;
        const shown = new Set(on ? this._items() : []);
        for (const [item, entry] of [...this._entries]) {
            if (shown.has(item))
                continue;
            this._disposeEntry(item, entry);
        }
        if (!on)
            return;
        // The shape hangs from the panel box's top (the monitor's top edge), as the island does.
        const topY = Math.round(Main.layoutManager.panelBox.get_transformed_position()[1]);
        for (const item of shown) {
            const button = this._findButton(item);
            let entry = this._entries.get(item);
            if (!entry)
                entry = this._makeEntry(item, button);
            entry.topY = topY;
            entry.button = button;
            this._clearCapsule(item, entry);
            this._bindButton(entry, button);
            this._bindContent(entry, this._findMenu(item, button));
        }
        // The ears: each notch may reach sideways only into the room between it and its
        // neighbour, so two neighbours' fills never fuse into one shape (see earFor).
        const wanted = Math.round(px(EAR));
        const spans = [...shown]
            .map(item => ({item, rect: this._spanOf(this._entries.get(item))}))
            .filter(({rect}) => rect)
            .sort((a, b) => a.rect.left - b.rect.left);
        for (let i = 0; i < spans.length; i++) {
            const {item, rect} = spans[i];
            const before = spans[i - 1]?.rect;
            const after = spans[i + 1]?.rect;
            const leftRoom = before ? rect.left - before.right : Infinity;
            const rightRoom = after ? after.left - rect.right : Infinity;
            // The shader's shoulder is one value for both sides: the narrower side decides.
            const entry = this._entries.get(item);
            entry.ear = Math.round(Math.min(earFor(leftRoom, wanted), earFor(rightRoom, wanted)));
        }
        for (const item of shown)
            this._retarget(this._entries.get(item));
    }

    /** An entry's item's place in the bar ({left, right}), or null before it is laid out. */
    _spanOf(entry) {
        const [x] = entry?.button?.get_transformed_position() ?? [];
        const [width] = entry?.button?.get_transformed_size() ?? [];
        return Number.isFinite(x) && Number.isFinite(width) && width > 0 ? {left: x, right: x + width} : null;
    }

    destroy() {
        // Nothing queued may run against what is freed below (a signal fired
        // while tearing down can queue one more update).
        this._destroyed = true;
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
        for (const [source, id] of this._signals)
            source.disconnect(id);
        this._signals = [];
        for (const [item] of this._itemSignals ?? [])
            this._unwatch(item);
        this._itemSignals?.clear();
        this._offPalette?.();
        this._offPalette = null;
        for (const [item, entry] of [...this._entries])
            this._disposeEntry(item, entry);
        this._entries.clear();
        Main.layoutManager.uiGroup.remove_child(this._container);
        this._container.destroy();
        this._container = null;
    }
}
