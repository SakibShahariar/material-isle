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

/**
 * What a bar item's notch holds, from the GNOME role it was registered under
 * (Main.panel.statusArea, panel.js) and nothing else:
 * - 'isle-page': fully custom Isle content (Accessibility, Dwell Click, Input Sources),
 * - 'adapted': GNOME's functionality kept, presented in an Isle interface (Quick Settings,
 *   the clock's calendar): their content is still native until its adapter lands,
 * - 'native': anything else, third-party or GNOME's own: its popup stays untouched
 *   (Activities has no popup; extension and tray items own theirs).
 */
export function contentKind(role) {
    if (['a11y', 'dwellClick', 'keyboard'].includes(role))
        return 'isle-page';
    if (['quickSettings', 'dateMenu'].includes(role))
        return 'adapted';
    return 'native';
}

/** The accessibility toggles, exactly as GNOME's ATIndicator builds them
 * (ui/status/accessibility.js): same schemas, same keys, same semantics. */
export const A11Y_ITEMS = [
    {schema: 'org.gnome.desktop.a11y.interface', key: 'high-contrast', label: 'High Contrast', group: 'Seeing'},
    {schema: 'org.gnome.desktop.a11y.applications', key: 'screen-magnifier-enabled', label: 'Zoom', group: 'Seeing'},
    {schema: 'org.gnome.desktop.interface', key: 'text-scaling-factor', label: 'Large Text', kind: 'largeText', group: 'Seeing'},
    {schema: 'org.gnome.desktop.a11y.applications', key: 'screen-reader-enabled', label: 'Screen Reader', group: 'Seeing'},
    {schema: 'org.gnome.desktop.wm.preferences', key: 'visual-bell', label: 'Visual Alerts', group: 'Hearing'},
    {schema: 'org.gnome.desktop.a11y.applications', key: 'screen-keyboard-enabled', label: 'Screen Keyboard', group: 'Typing'},
    {schema: 'org.gnome.desktop.a11y.keyboard', key: 'stickykeys-enable', label: 'Sticky Keys', group: 'Typing'},
    {schema: 'org.gnome.desktop.a11y.keyboard', key: 'slowkeys-enable', label: 'Slow Keys', group: 'Typing'},
    {schema: 'org.gnome.desktop.a11y.keyboard', key: 'bouncekeys-enable', label: 'Bounce Keys', group: 'Typing'},
    {schema: 'org.gnome.desktop.a11y.keyboard', key: 'mousekeys-enable', label: 'Mouse Keys', group: 'Pointing'},
];

/** `items` in contiguous groups, in their order: [{group, items}]. A group met
 * again later is a group again (the order is the list's, never sorted here). */
export function groupedItems(items) {
    const groups = [];
    for (const item of items ?? []) {
        const last = groups[groups.length - 1];
        if (last && last.group === item.group)
            last.items.push(item);
        else
            groups.push({group: item.group, items: [item]});
    }
    return groups;
}

/** The text-scaling-factor GNOME calls Large Text (accessibility.js DPI_FACTOR_LARGE). */
export const LARGE_TEXT_FACTOR = 1.25;

/** Whether an accessibility item is on, read `get` ({bool, double, reset}) - a
 * settings object or, in tests, a plain stand-in for one. */
export function a11yOn(item, get) {
    if (item.kind === 'largeText')
        return get.double(item.key) > 1.0;
    return get.bool(item.key);
}

/** Turns an accessibility item on or off through `set` ({bool, double, reset}): what
 * GNOME's own switch does, including resetting the factor rather than writing 1.0. */
export function a11ySet(item, set, on) {
    if (item.kind === 'largeText') {
        if (on)
            set.double(item.key, LARGE_TEXT_FACTOR);
        else
            set.reset(item.key);
        return;
    }
    set.bool(item.key, on);
}

/** The dwell click toggle, as GNOME's DwellClickIndicator reads it (ui/status/dwellClick.js). */
export const DWELL_ITEM = {schema: 'org.gnome.desktop.a11y.mouse', key: 'dwell-click-enabled', label: 'Dwell Click'};

/** A label for an input source (`['xkb', 'us']`, `['ibus', 'mozc-jp']`), as GNOME's
 * input source list shows it: the layout id, the second part of an XKB source. */
export function inputSourceLabel(source) {
    const [type, id] = source ?? [];
    if (!id)
        return '';
    if (type === 'xkb')
        return String(id).split('+').slice(0, 2).join('').toUpperCase();
    return String(id);
}

/** Whether a notch update may be queued: not while one waits, and never after the
 * engine was destroyed (a signal fired while tearing down can ask for one more;
 * it must not run against the freed actors). Used by barNotches.js `_queue`. */
export function canQueue({laterId = 0, destroyed = false} = {}) {
    return !laterId && !destroyed;
}

/** The input source in use: the first of GNOME's most-recently-used sources
 * (`mru-sources`), else the first listed one, else null. */
export function activeSource(sources, mru) {
    return mru?.[0] ?? sources?.[0] ?? null;
}

/** Its label (see inputSourceLabel), or '' when there is no source. */
export function activeSourceLabel(sources, mru) {
    return inputSourceLabel(activeSource(sources, mru));
}

/** Where a scroll view should scroll to keep a focused row in sight, moving as
 * little as it can: `row` is the row's {top, bottom} in the scrolled content,
 * `view` the visible {top, height} and `range` the adjustment's {value, max}.
 * A row already fully visible leaves it where it is; one above or below is
 * brought just inside the nearer edge, within the scrollable range. */
export function scrollTarget({rowTop, rowBottom, viewTop, viewHeight, value, max}) {
    const top = viewTop;
    const bottom = viewTop + viewHeight;
    let target = value;
    if (rowTop < top)
        target = value - (top - rowTop);
    else if (rowBottom > bottom)
        target = value + (rowBottom - bottom);
    return Math.min(max, Math.max(0, Math.round(target)));
}

/** `rect` kept within `monitor` ({x, width}) sideways: an open notch never reaches
 * past the display's edge, where its ear would be cut. Its top stays the bar's.
 * The monitor's span, not its work area: the notch hangs from the panel box,
 * which spans the monitor (the island is placed against monitor.y too). Each
 * side is clamped into the span, so a rect past an edge comes back inside
 * instead of swapping sides; a monitor without finite geometry changes
 * nothing. The open rect always holds its item's button, which is on the
 * monitor, so clamping never detaches the notch from its item. */
export function clampRect(rect, monitor) {
    if (!monitor || ![monitor.x, monitor.width].every(Number.isFinite))
        return rect;
    const clamp = value => Math.min(Math.max(value, monitor.x), monitor.x + monitor.width);
    return {...rect, left: clamp(rect.left), right: clamp(rect.right)};
}
