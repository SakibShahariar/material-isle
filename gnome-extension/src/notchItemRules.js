// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: the pure decisions behind barNotches.js — which panel
// items become notches, what opens one, and the rectangles its shape springs
// between. Kept free of GNOME imports (like barRules.js) so the node tests
// can pin the behaviour; barNotches.js is the thin actor adapter over this.

/** The theme classes that paint a panel item's own capsule (see floating-capsule.css). */
export const CAPSULE_CLASSES = ['panel-button', 'clock-display', 'clock'];

/** Whether an actor with these style class names carries a capsule of its own. */
export function isCapsuleActor(classNames) {
    const names = typeof classNames === 'string' ? classNames.split(/\s+/).filter(Boolean) : classNames ?? [];
    return CAPSULE_CLASSES.some(name => names.includes(name));
}

/** How an item opens, from what GNOME gives it: its menu, the overview, or only its own click.
 * Activities carries a dummy menu that never opens, so the overview decides there. */
export function itemKind({isActivities = false, hasRealMenu = false} = {}) {
    if (isActivities)
        return 'overview';
    return hasRealMenu ? 'menu' : 'plain';
}

/** Whether this item's notch is open right now, from its own source alone: a menu item is
 * open exactly while its menu is (GNOME's menu manager keeps at most one menu open, so
 * another item opening closes this one through GNOME itself), the overview item while the
 * overview shows, a plain item only for its pulse. */
export function isItemOpen(kind, {menuOpen = false, overviewOpen = false, pulseOpen = false} = {}) {
    if (kind === 'menu')
        return !!menuOpen;
    if (overviewOpen && kind === 'overview')
        return true;
    if (pulseOpen && kind === 'plain')
        return true;
    return false;
}

/** How far the fill has travelled from the resting surface colour to the open primary:
 * fully open on primary, a hover part-way, at rest none. */
export function fillFactor({open = false, hover = false} = {}) {
    if (open)
        return 1;
    return hover ? 0.35 : 0;
}

/** The smallest rectangle ({left, top, right, bottom}) holding both `a` and `b`. */
export function unionRect(a, b) {
    return {
        left: Math.min(a.left, b.left),
        top: Math.min(a.top, b.top),
        right: Math.max(a.right, b.right),
        bottom: Math.max(a.bottom, b.bottom),
    };
}

/** `rect` grown by `pad` on every side (in the caller's units). */
export function padRect(rect, pad) {
    return {
        left: rect.left - pad,
        top: rect.top - pad,
        right: rect.right + pad,
        bottom: rect.bottom + pad,
    };
}

/** Where an open notch's body reaches: its item and its opened content (a menu), padded,
 * so the shape cradles the content instead of ending at its edges. Without content yet
 * (the menu has no allocation this frame) it is the item alone. */
export function openRect(buttonRect, menuRect, pad = 0) {
    return menuRect ? unionRect(buttonRect, padRect(menuRect, pad)) : {...buttonRect};
}

/** Where a content-less item's notch pulses: a little wider, and reaching down by half
 * its own height, then settling back — it has nothing to hold open. */
export function pulseRect(rect) {
    const side = Math.max(4, 0.08 * (rect.right - rect.left));
    const down = 0.5 * (rect.bottom - rect.top);
    return {
        left: rect.left - side,
        top: rect.top,
        right: rect.right + side,
        bottom: rect.bottom + down,
    };
}

/** The ear a notch may show on a side, from the room between it and its neighbour
 * (`room` CSS px, `Infinity` at the screen's edge): at most `wanted`, at most half the
 * room less a hair, and never so deep that two neighbours' ears meet and their fills
 * fuse into one shape (what an unclamped 14 px ear did in an 8 px gap). */
export function earFor(room, wanted) {
    if (!(room > 0) || !(wanted > 0))
        return 0;
    return Math.max(0, Math.min(wanted, (room - 2) / 2));
}

/** The bounds an item's shader actor needs while its springs travel from `current` to
 * `target` ({left, right, bottom}): both, plus an ear of room each side and `slack`
 * extra while moving (the island's room, see island.js `_roomFor`), so a spring's
 * overshoot is never clipped. At rest only the ears remain. */
export function shapeBounds(current, target, ear, slack = 0) {
    const moving = current.left !== target.left || current.right !== target.right ||
        current.bottom !== target.bottom;
    const extra = moving ? slack : 0;
    return {
        left: Math.min(current.left, target.left) - ear - extra,
        right: Math.max(current.right, target.right) + ear + extra,
        bottom: Math.max(current.bottom, target.bottom) + extra,
    };
}

/** The body's bottom corner radius (CSS-units caller): the wanted radius, at most half
 * the part below the bar's top and half the width, never negative. */
export function bodyRadius(width, belowTop, wanted) {
    return Math.max(0, Math.min(wanted, belowTop / 2, width / 2));
}

/** `a` (RGBA 0..1) moved `t` of the way towards `b`: the fill between rest and open. */
export function lerpColor(a, b, t) {
    const tt = Math.min(1, Math.max(0, t));
    const alpha = a.length > 3 && b.length > 3;
    const out = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * tt);
    if (alpha)
        out.push(a[3] + (b[3] - a[3]) * tt);
    return out;
}
