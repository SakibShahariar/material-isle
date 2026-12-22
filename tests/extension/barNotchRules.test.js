// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {
    A11Y_ITEMS, LARGE_TEXT_FACTOR, a11yOn, a11ySet, activeSource, activeSourceLabel, bodyRadius, canQueue, clampRect, contentKind, earFor, groupedItems, scrollTarget,
    fillFactor, inputSourceLabel, isCapsuleActor, isItemOpen, itemKind,
    lerpColor, openRect, padRect, pulseRect, shapeBounds, unionRect,
} from '../../gnome-extension/src/notchItemRules.js';

test('neighbouring notches never fuse: the ear fits in the room between items', () => {
    // The floating-capsule bar: 4 px margins each side, 8 px between items. Two 14 px
    // ears met there and the fills merged into one shape (seen in a real screenshot).
    assert.equal(earFor(8, 14), 3);
    // Plenty of room (or the screen's edge): the full ear.
    assert.equal(earFor(Infinity, 14), 14);
    assert.equal(earFor(100, 14), 14);
    // Exactly enough room for the two ears and a hair between them.
    assert.equal(earFor(30, 14), 14);
    // Touching items: no ear at all, never a negative one.
    assert.equal(earFor(2, 14), 0);
    assert.equal(earFor(0, 14), 0);
    assert.equal(earFor(8, 0), 0);
});

// Floating-capsule individual items, as GNOME panel actors present them:
// a menu button (Quick Settings, clock), Activities, a plain button.
const clockButton = {name: 'clock', classes: ['panel-button', 'clock-display'], hasRealMenu: true};
const activities = {name: 'panelActivities', classes: ['panel-button'], hasRealMenu: false, isActivities: true};
const plainButton = {name: 'extension-toggle', classes: ['panel-button'], hasRealMenu: false};

const button = {left: 100, top: 6, right: 180, bottom: 34};
const menu = {left: 70, top: 40, right: 330, bottom: 300};

test('each panel item is classified by what GNOME gives it, with nothing hardcoded', () => {
    assert.equal(itemKind(clockButton), 'menu');
    assert.equal(itemKind(activities), 'overview');
    // A dummy menu (Activities' own) is not a real menu: no actor of its own.
    assert.equal(itemKind({isActivities: true, hasRealMenu: false}), 'overview');
    assert.equal(itemKind(plainButton), 'plain');
    assert.equal(itemKind({}), 'plain');
});

test('a notch is open exactly while its own source is, independently of the others', () => {
    // Menu items follow their menu only.
    assert.equal(isItemOpen('menu', {menuOpen: true}), true);
    assert.equal(isItemOpen('menu', {menuOpen: false, overviewOpen: true, pulseOpen: true}), false);
    // Activities follows the overview only.
    assert.equal(isItemOpen('overview', {overviewOpen: true, menuOpen: true}), true);
    assert.equal(isItemOpen('overview', {menuOpen: true}), false);
    // Plain items pulse only.
    assert.equal(isItemOpen('plain', {pulseOpen: true}), true);
    assert.equal(isItemOpen('plain', {menuOpen: true, overviewOpen: true}), false);
    // One menu at a time is GNOME menu-manager's doing: when another item's menu
    // opens, this item's menuOpen goes false and its notch follows it shut.
    assert.equal(isItemOpen('menu', {menuOpen: false}), false);
});

test('the fill travels surface -> primary: open fully, hover part-way, rest not at all', () => {
    assert.equal(fillFactor({open: true, hover: true}), 1);
    assert.equal(fillFactor({open: true}), 1);
    assert.equal(fillFactor({hover: true}), 0.35);
    assert.equal(fillFactor({}), 0);
    assert.deepEqual(lerpColor([0, 0, 0, 1], [1, 1, 1, 1], 0), [0, 0, 0, 1]);
    assert.deepEqual(lerpColor([0, 0, 0, 1], [1, 0.5, 0, 0.5], 0.5), [0.5, 0.25, 0, 0.75]);
    assert.deepEqual(lerpColor([0, 0, 0], [1, 1, 1], 2), [1, 1, 1]);
});

test('an open menu item cradles its button and its menu, padded; items never merge', () => {
    assert.deepEqual(openRect(button, menu, 10),
        {left: 60, top: 6, right: 340, bottom: 310});
    // Before the menu has an allocation, the open rect is the item alone.
    assert.deepEqual(openRect(button, null, 10), button);
    // A neighbouring item keeps its own rectangle where it sits in the bar:
    // the two items' own spans never meet, however far their menus reach below.
    const neighbour = {left: 200, top: 6, right: 260, bottom: 34};
    const mine = openRect(button, menu, 10);
    assert.equal(mine.top, button.top);
    assert.ok(button.right < neighbour.left);
    assert.equal(neighbour.top, button.top);
    assert.deepEqual(padRect(button, 4), {left: 96, top: 2, right: 184, bottom: 38});
    assert.deepEqual(unionRect(button, menu), {left: 70, top: 6, right: 330, bottom: 300});
});

test('a plain item pulses down and out a little, never up into the edge', () => {
    const rect = pulseRect(button);
    assert.ok(rect.left < button.left && rect.right > button.right);
    assert.ok(rect.bottom > button.bottom);
    assert.equal(rect.top, button.top);
});

test('while springs travel, the actor bounds cover both ends plus ears and slack', () => {
    const current = {left: 100, right: 180, bottom: 34};
    const target = {left: 60, right: 340, bottom: 310};
    assert.deepEqual(shapeBounds(current, target, 14, 16),
        {left: 60 - 30, right: 340 + 30, bottom: 310 + 16});
    // Closing again covers the same ground in reverse.
    assert.deepEqual(shapeBounds(target, current, 14, 16),
        {left: 60 - 30, right: 340 + 30, bottom: 310 + 16});
    // At rest there is no slack, only the ears.
    assert.deepEqual(shapeBounds(current, current, 14, 16),
        {left: 100 - 14, right: 180 + 14, bottom: 34});
});

test('the bottom radius is capped by the part below the bar and by half the width', () => {
    assert.equal(bodyRadius(80, 28, 16), 14);
    assert.equal(bodyRadius(20, 100, 16), 10);
    assert.equal(bodyRadius(200, 100, 16), 16);
    assert.equal(bodyRadius(200, 0, 16), 0);
});

test('only capsule-carrying actors have their paint cleared, layouts untouched', () => {
    assert.equal(isCapsuleActor('panel-button clock-display'), true);
    assert.equal(isCapsuleActor(['clock']), true);
    assert.equal(isCapsuleActor('workspace-dot'), false);
    assert.equal(isCapsuleActor('system-status-icon'), false);
    assert.equal(isCapsuleActor(''), false);
    assert.equal(isCapsuleActor(null), false);
});

// ── Notch content (notchContent.js, notchPages.js) ──────────────────────────

/** A stand-in for Gio.Settings over one schema: the same four calls a11yOn/a11ySet use. */
function fakeSettings(schema, values) {
    const key = k => `${schema}:${k}`;
    return {
        values,
        get: {
            bool: k => Boolean(values[key(k)]),
            double: k => values[key(k)] ?? 1.0,
            reset: k => delete values[key(k)],
        },
        set: {
            bool: (k, v) => (values[key(k)] = v),
            double: (k, v) => (values[key(k)] = v),
            reset: k => delete values[key(k)],
        },
    };
}

test('each GNOME role gets its content kind: Isle page, adapter, or native', () => {
    // Fully custom Isle content.
    for (const role of ['a11y', 'dwellClick', 'keyboard'])
        assert.equal(contentKind(role), 'isle-page');
    // Kept functionality, Isle presentation (their adapters come later).
    for (const role of ['quickSettings', 'dateMenu'])
        assert.equal(contentKind(role), 'adapted');
    // Native: Activities has no menu, third-party items own theirs.
    for (const role of ['activities', 'screenRecording', 'screenSharing', null])
        assert.equal(contentKind(role), 'native');
});

test('accessibility content reads and writes the same keys GNOME binds', () => {
    const highContrast = A11Y_ITEMS.find(i => i.key === 'high-contrast');
    const largeText = A11Y_ITEMS.find(i => i.key === 'text-scaling-factor');
    // GNOME's own schemas and keys, not copies of them.
    assert.equal(highContrast.schema, 'org.gnome.desktop.a11y.interface');
    assert.equal(largeText.schema, 'org.gnome.desktop.interface');

    const contrast = fakeSettings(highContrast.schema, {});
    assert.equal(a11yOn(highContrast, contrast.get), false);
    a11ySet(highContrast, contrast.set, true);
    assert.equal(contrast.values[`${highContrast.schema}:high-contrast`], true);
    assert.equal(a11yOn(highContrast, contrast.get), true);

    // Large Text: on writes GNOME's factor, off resets it (never 1.0), and both read back.
    const text = fakeSettings(largeText.schema, {'org.gnome.desktop.interface:text-scaling-factor': 1.0});
    assert.equal(a11yOn(largeText, text.get), false);
    a11ySet(largeText, text.set, true);
    assert.equal(text.values['org.gnome.desktop.interface:text-scaling-factor'], LARGE_TEXT_FACTOR);
    assert.equal(a11yOn(largeText, text.get), true);
    a11ySet(largeText, text.set, false);
    assert.equal(a11yOn(largeText, text.get), false);
    // GNOME's own change is seen too: the content syncs both ways.
    text.values['org.gnome.desktop.interface:text-scaling-factor'] = 1.5;
    assert.equal(a11yOn(largeText, text.get), true);
});

test('input sources are labelled from their ids, as GNOME lists them', () => {
    assert.equal(inputSourceLabel(['xkb', 'us']), 'US');
    assert.equal(inputSourceLabel(['xkb', 'us+intl']), 'USINTL');
    assert.equal(inputSourceLabel(['ibus', 'mozc-jp']), 'mozc-jp');
    assert.equal(inputSourceLabel(null), '');
    assert.equal(inputSourceLabel(['xkb', '']), '');
});

test('no notch update is queued while one waits, nor after destroy', () => {
    // The disable test in the VM queued one during teardown: it must not run.
    assert.equal(canQueue({laterId: 0, destroyed: false}), true);
    assert.equal(canQueue({laterId: 12, destroyed: false}), false);
    assert.equal(canQueue({laterId: 0, destroyed: true}), false);
    assert.equal(canQueue({laterId: 12, destroyed: true}), false);
    assert.equal(canQueue(), true);
});

test('the input source in use is GNOME\'s most recent one, shown not switched', () => {
    const sources = [['xkb', 'us'], ['xkb', 'de']];
    // GNOME's own record: the first of mru-sources is current.
    assert.deepEqual(activeSource(sources, [['xkb', 'de'], ['xkb', 'us']]), ['xkb', 'de']);
    assert.equal(activeSourceLabel(sources, [['xkb', 'de']]), 'DE');
    // Before any use, the first listed one.
    assert.equal(activeSourceLabel(sources, []), 'US');
    assert.deepEqual(activeSource(sources, null), ['xkb', 'us']);
    assert.equal(activeSourceLabel([], []), '');
});

test('a focused row is scrolled into sight by the least it can move', () => {
    const view = {viewTop: 0, viewHeight: 200, max: 400};
    // Already visible: no move.
    assert.equal(scrollTarget({...view, rowTop: 50, rowBottom: 90, value: 0}), 0);
    // Below the view: its bottom to the view's bottom.
    assert.equal(scrollTarget({...view, rowTop: 240, rowBottom: 280, value: 0}), 80);
    // Above the view (its rows are measured from the view's top): its top to the view's top.
    assert.equal(scrollTarget({...view, rowTop: -30, rowBottom: 10, value: 100}), 70);
    // Never past the scrollable range, nor negative.
    assert.equal(scrollTarget({...view, rowTop: 390, rowBottom: 430, value: 390}), 400);
    assert.equal(scrollTarget({...view, rowTop: 0, rowBottom: 40, value: 0}), 0);
});

test('an open notch stays within the display sideways', () => {
    const monitor = {x: 0, y: 0, width: 1280, height: 800};
    const rect = {left: 862, top: 0, right: 1284, bottom: 246};
    // Four px past the right edge: pulled back, the rest of the rect untouched.
    assert.deepEqual(clampRect(rect, monitor), {...rect, right: 1280});
    // Fully inside: unchanged, same object values.
    const inside = {left: 100, top: 0, right: 900, bottom: 200};
    assert.deepEqual(clampRect(inside, monitor), inside);
    // A menu hanging off the left edge of a second display is pulled right to it.
    const second = {x: 1280, y: 0, width: 1920, height: 1080};
    assert.deepEqual(clampRect({left: 1200, top: 0, right: 1600, bottom: 300}, second),
        {left: 1280, top: 0, right: 1600, bottom: 300});
    // No monitor: as it was.
    assert.deepEqual(clampRect(rect, null), rect);
    // A monitor with no finite geometry changes nothing.
    assert.deepEqual(clampRect(rect, {x: NaN, width: 1280}), rect);
    // Wider than the monitor: kept at the monitor's span, not shrunk further.
    assert.deepEqual(clampRect({left: -100, top: 0, right: 1400, bottom: 200}, monitor),
        {left: 0, top: 0, right: 1280, bottom: 200});
    // Entirely past an edge comes back inside (never swaps its sides out).
    assert.deepEqual(clampRect({left: -500, top: 0, right: -100, bottom: 200}, monitor),
        {left: 0, top: 0, right: 0, bottom: 200});
    // A monitor with a non-zero, negative origin (left of the primary).
    const leftOf = {x: -1920, y: -200, width: 1920, height: 1080};
    assert.deepEqual(clampRect({left: -2000, top: 0, right: -1700, bottom: 100}, leftOf),
        {left: -1920, top: 0, right: -1700, bottom: 100});
    // Its top and bottom are not the clamp's business: the notch hangs from the bar.
    const tall = {left: 100, top: 0, right: 900, bottom: 5000};
    assert.deepEqual(clampRect(tall, monitor), tall);
});

test('accessibility rows keep their order and are grouped by what they affect', () => {
    const groups = groupedItems(A11Y_ITEMS);
    // Every item once, in the same order as the list.
    assert.deepEqual(groups.flatMap(g => g.items), A11Y_ITEMS);
    // Contiguous groups, named by the first item of each.
    for (const {group, items} of groups)
        assert.ok(items.every(item => item.group === group));
    assert.deepEqual(groups.map(g => g.group), ['Seeing', 'Hearing', 'Typing', 'Pointing']);
    // A group met again later is a group again: nothing is merged across the list.
    const again = groupedItems([{group: 'A'}, {group: 'B'}, {group: 'A'}]);
    assert.deepEqual(again.map(g => g.group), ['A', 'B', 'A']);
    assert.deepEqual(groupedItems([]), []);
});
