// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Sakib Shahariar

import assert from 'node:assert/strict';
import {test} from 'node:test';

import {glassRect} from '../../gnome-extension/src/menuGlassRules.js';

const box = (x1, y1, x2, y2) => ({x1, y1, x2, y2});

test('the popup glass covers the menu box, in the coordinates of the actor under it', () => {
    // Upstream 1.9.0 MenuGlass._place: pointer + bin + content, each offset nested.
    assert.deepEqual(glassRect(box(10, 20, 300, 400), box(2, 4, 298, 396), box(1, 1, 257, 353)),
        {x: 13, y: 25, width: 256, height: 352});
});

test('nothing is drawn for a popup not placed or with no content', () => {
    assert.equal(glassRect(null, box(0, 0, 1, 1), box(0, 0, 1, 1)), null);
    // A menu box not allocated yet (width or height 0).
    assert.equal(glassRect(box(0, 0, 1, 1), box(0, 0, 1, 1), box(5, 5, 5, 100)), null);
    assert.equal(glassRect(box(0, 0, 1, 1), box(0, 0, 1, 1), box(5, 5, 100, 5)), null);
});
