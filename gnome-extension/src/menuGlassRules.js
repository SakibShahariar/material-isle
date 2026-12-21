// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

// Material Isle fork: the placement arithmetic of menuGlass.js, taken from
// upstream Isle 1.9.0's MenuGlass._place and kept pure here so the node tests
// can pin it (no GNOME imports).

/** The content's box in the coordinates of the actor Isle's glass is inserted
 * under, from the popup's three boxes (each {x1, y1, x2, y2}):
 * `pointer` the box pointer, `bin` the bin it draws its box in, `content` the
 * menu's own box. Null unless every part is placed and the content has size. */
export function glassRect(pointer, bin, content) {
    if (!pointer || !bin || !content)
        return null;
    const x = pointer.x1 + bin.x1 + content.x1;
    const y = pointer.y1 + bin.y1 + content.y1;
    const width = content.x2 - content.x1;
    const height = content.y2 - content.y1;
    if (!(width > 0) || !(height > 0))
        return null;
    return {x, y, width, height};
}

/** Where a native popup's glass goes: under the menu's box within the menu's
 * actor where that holds the box (Quick Settings), else beside it in what holds
 * the menu (a bar item's menu is its box). */
export function glassHost(pointer, actor) {
    return pointer === actor ? actor.get_parent() : actor;
}
