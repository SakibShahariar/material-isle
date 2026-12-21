// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: what a bar notch holds, independent of the notch itself.
// BarNotches owns the one notch engine (shape, springs, open state, placement);
// a NotchContent only reports whether its item is open and where its content
// lies, and may host Isle content while it is. Swapping the content never
// changes how a notch is drawn or animated, and no content draws a shape.
//
// Plain JS on purpose: the decisions can be tested in node, and only the
// contents that host real GNOME actors need them.

/** The interface, and what native menus have always been: GNOME's own popup. */
export class NotchContent {
    /** `onChanged` is called when the open state or the content's place changes. */
    constructor(onChanged = null) {
        this._onChanged = onChanged;
    }

    /** Whether the item is open now (its menu is, the overview is, its pulse is). */
    get open() {
        return false;
    }

    /** Where the open content lies, in stage coordinates, or null while it is not
     * placed yet (a menu that has just opened and has no allocation). */
    get rect() {
        return null;
    }

    /** Told the bar's baseline (the monitor's top) whenever the notch is placed. */
    setTop(_top) {}

    /** Told whether the notch is open, to start or stop any work of its own. */
    setActive(_active) {}

    _changed() {
        this._onChanged?.();
    }

    destroy() {}
}

/** A GNOME menu left exactly as GNOME draws it: the compatibility baseline. */
export class NativeMenuContent extends NotchContent {
    constructor(menu, onChanged) {
        super(onChanged);
        this._menu = menu;
        this._watch = menu.connect('open-state-changed', () => this._changed());
        this._boxWatch = menu.box.connect('notify::allocation', () => {
            if (this._menu?.isOpen)
                this._changed();
        });
    }

    get menu() {
        return this._menu;
    }

    get open() {
        return Boolean(this._menu?.isOpen);
    }

    get rect() {
        return boxRect(this._menu?.box);
    }

    destroy() {
        if (this._menu && this._watch) {
            try {
                this._menu.disconnect(this._watch);
                this._menu.box.disconnect(this._boxWatch);
            } catch (e) {
                // Already gone.
            }
        }
        this._watch = this._boxWatch = 0;
        this._menu = null;
    }
}

/** The menu's content box as a rect, or null while it is unplaced or unmapped. */
export function boxRect(box) {
    if (!box)
        return null;
    const [x, y] = box.get_transformed_position();
    const [width, height] = box.get_transformed_size();
    if (![x, y, width, height].every(Number.isFinite) || !(width > 0 && height > 0) || !box.mapped)
        return null;
    return {left: x, top: y, right: x + width, bottom: y + height};
}

/** GNOME's menu stays the driver (its open state, its grab, Esc and click-outside
 * closing, its keyboard handling, its items and their bindings), while an Isle page
 * takes its place on screen: the menu's items are hidden, not removed, so every
 * setting stays bound, and the page shows in the menu's own box. The page is a
 * regular Isle `Page`, with its lifecycle (setActive) run from the menu's state. */
export class IslePageContent extends NotchContent {
    constructor(menu, page, onChanged) {
        super(onChanged);
        this._menu = menu;
        this._page = page;
        this._menuStyle = menu.actor.get_style?.() ?? '';
        this._hidden = new Map();
        this._watch = menu.connect('open-state-changed', () => this._sync());
        this._closeWatch = page.connect('request-close', () => this._menu?.close());
        this._sync();
    }

    get menu() {
        return this._menu;
    }

    get page() {
        return this._page;
    }

    get open() {
        return Boolean(this._menu?.isOpen);
    }

    get rect() {
        return boxRect(this._menu?.box);
    }

    _sync() {
        if (!this._menu || !this._page)
            return;
        if (this._menu.isOpen) {
            if (!this._page.get_parent()) {
                // Its items give way (kept: their bindings are the source of truth).
                for (const child of this._menu.box.get_children()) {
                    this._hidden.set(child, child.visible);
                    child.hide();
                }
                // The popup's own shell gives way to the notch's outline.
                this._menu.actor.set_style(
                    `${this._menuStyle} background-color: transparent; border: none; box-shadow: none;`.trim());
                this._menu.box.add_child(this._page);
                this._page.show();
                this._page.setActive(true);
            }
        } else if (this._page.get_parent()) {
            this._page.setActive(false);
            this._page.hide();
            this._menu.box.remove_child(this._page);
            for (const [child, wasVisible] of this._hidden) {
                if (wasVisible)
                    child.show();
            }
            this._hidden.clear();
            this._menu.actor.set_style(this._menuStyle || null);
        }
        this._changed();
    }

    destroy() {
        if (this._menu && this._watch) {
            try {
                this._menu.disconnect(this._watch);
            } catch (e) {
                // Already gone.
            }
        }
        this._watch = 0;
        if (this._page) {
            try {
                this._page.disconnect(this._closeWatch);
            } catch (e) {
                // Already gone.
            }
            this._page.setActive(false);
            this._page.destroy();
        }
        this._page = null;
        // The menu (GNOME's) is left as it was found.
        if (this._menu) {
            for (const [child, wasVisible] of this._hidden) {
                if (wasVisible)
                    child.show();
            }
            this._menu.actor.set_style(this._menuStyle || null);
        }
        this._hidden.clear();
        this._menu = null;
    }
}
